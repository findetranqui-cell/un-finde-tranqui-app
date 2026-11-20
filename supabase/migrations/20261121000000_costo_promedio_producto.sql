-- =============================================================================
-- Costo unitario = promedio de los precios de compra de TODOS los proveedores
--
-- Hasta ahora mermas y ajustes valorizaban con el ÚLTIMO precio de compra
-- registrado (costo_vigente_producto / SELECT ... ORDER BY fecha DESC LIMIT 1).
-- La regla pasa a ser el promedio simple de producto_proveedor.precio_compra
-- de todos los proveedores asociados al producto, redondeado a 2 decimales.
--
-- Decisiones:
--   * Se crea `costo_promedio_producto()` con nombre nuevo en lugar de mutar
--     `costo_vigente_producto()`: el nombre antiguo seguiría mintiendo sobre
--     su semántica. La función anterior queda intacta por compatibilidad.
--   * Sin proveedores asociados, `costo_promedio_producto()` devuelve NULL.
--     Cada flujo conserva su fallback actual:
--       - merma  → precio_venta del producto (si tampoco hay, se rechaza);
--       - ajuste → NULL = "Sin costo", impacto 0 en esa línea.
--   * Los documentos ya registrados NO se recalculan: merma.costo_unitario y
--     ajuste_inventario.costo_unitario son snapshots históricos.
--   * Fuera de alcance: la ganancia del dashboard (panel.ts) y el precio de
--     referencia de compras sugeridas siguen con su criterio propio.
--
-- Verificación manual después de aplicar:
--   select public.costo_promedio_producto(<id_producto>);
--   select id_producto, precio_compra from public.producto_proveedor
--    where id_producto = <id_producto>;
-- =============================================================================

-- ---------- Helper: promedio de precios de compra ----------
create or replace function public.costo_promedio_producto(p_id_producto integer)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select round(avg(pp.precio_compra), 2)
  from public.producto_proveedor pp
  where pp.id_producto = p_id_producto;
$$;

comment on function public.costo_promedio_producto(integer) is
'Promedio (2 decimales) de los precios de compra de todos los proveedores del producto. NULL si no tiene proveedores asociados.';

comment on function public.costo_vigente_producto(integer) is
'LEGACY: último precio de compra registrado (fallback a precio de venta). Ya no se usa para valorizar mermas ni ajustes; ver costo_promedio_producto().';

revoke execute on function public.costo_promedio_producto(integer) from public, anon;
grant  execute on function public.costo_promedio_producto(integer) to authenticated;

-- ---------- RPC: registrar documento de merma ----------
-- Cuerpo completo (CREATE OR REPLACE). Único cambio funcional: el costo sale
-- de costo_promedio_producto() con fallback a precio_venta. Además el costo
-- calculado en la primera pasada se reutiliza en la segunda, para que el
-- total de la cabecera y las líneas guardadas usen exactamente el mismo valor.
create or replace function public.registrar_documento_merma(
  p_items         jsonb,
  p_observaciones text default null,
  p_ip            text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario      uuid := auth.uid();
  v_fecha        timestamptz := now();
  v_ip           text := coalesce(nullif(trim(coalesce(p_ip, '')), ''), 'no disponible');
  v_item         jsonb;
  v_id_producto  integer;
  v_cantidad     integer;
  v_motivo       text;
  v_stock        integer;
  v_nombre       text;
  v_precio_venta numeric(10,2);
  v_costo        numeric(10,2);
  v_costos       jsonb := '{}'::jsonb;
  v_productos    integer[] := '{}'::integer[];
  v_unidades     integer := 0;
  v_total        numeric(12,2) := 0;
  v_id_doc       integer;
  v_codigo       text;
  v_detalle      jsonb := '[]'::jsonb;
  v_motivos      constant text[] := array['Dañado', 'Vencido', 'Robo', 'Merma Desconocida'];
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede registrar mermas';
  end if;

  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'El detalle de la merma no es válido';
  end if;

  -- 1) Validar y bloquear en orden para evitar condiciones de carrera.
  for v_item in
    select value from jsonb_array_elements(p_items) order by (value->>'id_producto')::integer
  loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad    := (v_item->>'cantidad')::integer;
    v_motivo      := nullif(trim(coalesce(v_item->>'motivo', '')), '');

    if v_id_producto is null or v_cantidad is null then
      raise exception 'Cada línea debe indicar el producto y la cantidad';
    end if;

    if v_cantidad < 0 then
      raise exception 'Solo se permiten salidas de stock en una merma';
    end if;

    if v_cantidad = 0 then
      continue; -- sin variación física: no genera línea en el Kardex
    end if;

    if v_id_producto = any(v_productos) then
      raise exception 'No se puede repetir el mismo producto en una merma';
    end if;
    v_productos := array_append(v_productos, v_id_producto);

    if v_motivo is null or not (v_motivo = any(v_motivos)) then
      raise exception 'Debe seleccionar un motivo para proceder con la merma';
    end if;

    select stock_actual, nombre, precio_venta into v_stock, v_nombre, v_precio_venta
      from public.producto
     where id_producto = v_id_producto and estado = 'activo'
     for update;

    if not found then
      raise exception 'El producto % no existe o está inactivo', v_id_producto;
    end if;

    if v_cantidad > v_stock then
      raise exception 'No se puede mermar una cantidad mayor al stock registrado en el sistema (%: stock %, merma %)',
        v_nombre, v_stock, v_cantidad;
    end if;

    -- Promedio de todos los proveedores; sin proveedores, precio de venta.
    v_costo := coalesce(public.costo_promedio_producto(v_id_producto), v_precio_venta, 0);

    if v_costo is null or v_costo <= 0 then
      raise exception 'El producto % no tiene un costo unitario registrado', v_nombre;
    end if;

    v_costos   := v_costos || jsonb_build_object(v_id_producto::text, v_costo);
    v_unidades := v_unidades + v_cantidad;
    v_total    := v_total + round(v_costo * v_cantidad, 2);
  end loop;

  if v_unidades = 0 then
    raise exception 'Agrega al menos un producto con unidades a mermar';
  end if;

  -- 2) Cabecera con fecha del servidor, IP y usuario.
  insert into public.merma_documento
    (id_usuario, fecha, total_unidades, total_perdida, observaciones, ip_registro)
  values
    (v_usuario, v_fecha, v_unidades, v_total,
     nullif(trim(coalesce(p_observaciones, '')), ''), v_ip)
  returning id_documento_merma into v_id_doc;

  v_codigo := 'MER-' || lpad(v_id_doc::text, 6, '0');

  -- 3) Líneas, Kardex y stock.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad    := (v_item->>'cantidad')::integer;
    v_motivo      := trim(v_item->>'motivo');

    continue when v_cantidad = 0;

    -- Mismo costo validado y sumado en la primera pasada.
    v_costo := (v_costos ->> v_id_producto::text)::numeric;

    insert into public.merma
      (id_producto, id_usuario, cantidad, motivo, fecha, costo_unitario, observaciones, id_documento_merma)
    values
      (v_id_producto, v_usuario, v_cantidad, v_motivo, v_fecha, v_costo,
       nullif(trim(coalesce(p_observaciones, '')), ''), v_id_doc);

    insert into public.movimiento_inventario
      (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_documento_merma)
    values
      (v_id_producto, v_usuario, 'salida', v_cantidad, v_fecha, 'Merma - ' || v_motivo,
       'Documento de merma ' || v_codigo, v_id_doc);

    update public.producto
       set stock_actual = stock_actual - v_cantidad,
           updated_at = now()
     where id_producto = v_id_producto;

    perform public.sincronizar_alerta_stock(v_id_producto);

    v_detalle := v_detalle || jsonb_build_object(
      'id_producto', v_id_producto,
      'cantidad', v_cantidad,
      'motivo', v_motivo,
      'costo_unitario', v_costo
    );
  end loop;

  -- 4) Auditoría: fecha/hora del servidor, IP y usuario que aprobó.
  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
  values (
    'merma_documento', v_id_doc, 'crear', v_usuario,
    jsonb_build_object(
      'codigo', v_codigo,
      'fecha_servidor', v_fecha,
      'ip', v_ip,
      'total_unidades', v_unidades,
      'total_perdida', v_total,
      'items', v_detalle
    ),
    v_fecha
  );

  return jsonb_build_object(
    'id_documento_merma', v_id_doc,
    'codigo', v_codigo,
    'total_unidades', v_unidades,
    'total_perdida', v_total
  );
end;
$$;

comment on function public.registrar_documento_merma(jsonb, text, text) is
'Registra un documento de merma con varios productos: valoriza con el costo promedio de todos los proveedores, descuenta stock, genera las salidas en el Kardex y deja auditoría con IP, fecha del servidor y usuario.';

-- ---------- RPC: registrar ajuste especial ----------
-- Cuerpo completo (CREATE OR REPLACE). Único cambio funcional: el costo sale
-- de costo_promedio_producto(). El catálogo de motivos se mantiene igual.
create or replace function public.registrar_ajuste_especial(
  p_items       jsonb,
  p_observacion text default null,
  p_ip          text default null,
  p_estacion    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario          uuid := auth.uid();
  v_id_documento     integer;
  v_item             jsonb;
  v_items_calculados jsonb := '[]'::jsonb;
  v_id_producto      integer;
  v_stock_fisico     integer;
  v_motivo           text;
  v_stock_actual     integer;
  v_estado           public.estado_general;
  v_costo            numeric(10,2);
  v_diferencia       integer;
  v_impacto          numeric(12,2);
  v_impacto_total    numeric(12,2) := 0;
  v_lineas           integer := 0;
  v_productos        integer[] := '{}'::integer[];
  v_id_ajuste        integer;
  v_id_movimiento    integer;
begin
  -- 1) Autorización
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede registrar ajustes especiales';
  end if;

  -- 2) Validación de forma del payload
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'Los ítems del ajuste deben ser un array JSON';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Agrega al menos un producto al ajuste';
  end if;

  if jsonb_array_length(p_items) > 200 then
    raise exception 'No puedes agregar más de 200 productos en un ajuste';
  end if;

  -- 3) Primera pasada: validar, bloquear y calcular.
  for v_item in
    select value
    from jsonb_array_elements(p_items)
    order by
      case
        when (value->>'id_producto') ~ '^\d+$' then (value->>'id_producto')::integer
        else 2147483647
      end
  loop
    begin
      v_id_producto  := (v_item->>'id_producto')::integer;
      v_stock_fisico := (v_item->>'stock_fisico')::integer;
      v_motivo       := trim(coalesce(v_item->>'motivo', ''));
    exception when others then
      raise exception 'Cada detalle debe incluir id_producto, stock_fisico y motivo válidos';
    end;

    if v_id_producto is null or v_id_producto <= 0 then
      raise exception 'Selecciona un producto';
    end if;

    if v_stock_fisico is null or v_stock_fisico < 0 then
      raise exception 'No se puede realizar un ajuste de salida mayor al stock registrado en el sistema';
    end if;

    if v_motivo is null
       or v_motivo not in (
         'Sobrante de Inventario',
         'Reclasificación de Código',
         'Consumo Interno / Muestras'
       ) then
      raise exception 'Debe seleccionar un motivo de ajuste válido para cada producto afectado';
    end if;

    if v_id_producto = any(v_productos) then
      raise exception 'No se puede repetir el mismo producto en un ajuste';
    end if;
    v_productos := array_append(v_productos, v_id_producto);

    select stock_actual, estado
      into v_stock_actual, v_estado
      from public.producto
     where id_producto = v_id_producto
     for update;

    if not found then
      raise exception 'El producto % no existe', v_id_producto;
    end if;

    if v_estado <> 'activo' then
      raise exception 'El producto % está inactivo', v_id_producto;
    end if;

    -- Costo promedio de todos los proveedores. Sin proveedores queda NULL
    -- (UI: "Sin costo") y el impacto de la línea es 0.
    v_costo := public.costo_promedio_producto(v_id_producto);

    v_diferencia := v_stock_fisico - v_stock_actual;
    v_impacto    := coalesce(v_costo, 0) * v_diferencia;

    v_items_calculados := v_items_calculados || jsonb_build_object(
      'id_producto',    v_id_producto,
      'stock_fisico',   v_stock_fisico,
      'stock_anterior', v_stock_actual,
      'costo_unitario', v_costo,
      'diferencia',     v_diferencia,
      'impacto',        v_impacto,
      'motivo',         v_motivo
    );

    if v_diferencia <> 0 then
      v_lineas        := v_lineas + 1;
      v_impacto_total := v_impacto_total + v_impacto;
    end if;
  end loop;

  -- 4) Si no hay ninguna línea con diferencia, no se crea documento
  if v_lineas = 0 then
    raise exception 'No hay diferencias para aplicar';
  end if;

  -- 5) Cabecera del ajuste especial
  insert into public.documento_ajuste (
    id_usuario, ip_registro, estacion, observacion,
    lineas_procesadas, impacto_financiero
  ) values (
    v_usuario,
    nullif(trim(coalesce(p_ip, '')), ''),
    nullif(trim(coalesce(p_estacion, '')), ''),
    nullif(trim(coalesce(p_observacion, '')), ''),
    v_lineas,
    v_impacto_total
  ) returning id_documento into v_id_documento;

  -- 6) Segunda pasada: insertar líneas, Kardex, actualizar stock y alertas
  for v_item in select value from jsonb_array_elements(v_items_calculados) loop
    if (v_item->>'diferencia')::integer = 0 then
      continue;  -- CA 6: sin variación, se omite del Kardex
    end if;

    v_id_producto  := (v_item->>'id_producto')::integer;
    v_stock_fisico := (v_item->>'stock_fisico')::integer;
    v_stock_actual := (v_item->>'stock_anterior')::integer;
    v_motivo       := v_item->>'motivo';
    v_costo        := (v_item->>'costo_unitario')::numeric;
    v_diferencia   := (v_item->>'diferencia')::integer;
    v_impacto      := (v_item->>'impacto')::numeric;

    insert into public.ajuste_inventario (
      id_producto, id_usuario,
      stock_anterior, stock_fisico, diferencia,
      motivo, fecha, observaciones,
      id_documento, costo_unitario, impacto
    ) values (
      v_id_producto, v_usuario,
      v_stock_actual, v_stock_fisico, v_diferencia,
      v_motivo, now(), nullif(trim(coalesce(p_observacion, '')), ''),
      v_id_documento, v_costo, v_impacto
    ) returning id_ajuste into v_id_ajuste;

    insert into public.movimiento_inventario (
      id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones,
      id_documento_ajuste
    ) values (
      v_id_producto, v_usuario,
      (case when v_diferencia > 0 then 'entrada' else 'salida' end)::public.tipo_movimiento,
      abs(v_diferencia),
      now(),
      'Ajuste especial · ' || v_motivo,
      'Documento #' || v_id_documento,
      v_id_documento
    ) returning id_movimiento into v_id_movimiento;

    update public.ajuste_inventario
       set id_movimiento = v_id_movimiento
     where id_ajuste = v_id_ajuste;

    update public.producto
       set stock_actual = v_stock_fisico,
           updated_at   = now()
     where id_producto = v_id_producto;

    perform public.sincronizar_alerta_stock(v_id_producto);
  end loop;

  -- 7) Auditoría del documento
  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'documento_ajuste',
    v_id_documento,
    'crear',
    v_usuario,
    jsonb_build_object(
      'lineas',   v_lineas,
      'impacto',  v_impacto_total,
      'ip',       nullif(trim(coalesce(p_ip, '')), ''),
      'estacion', nullif(trim(coalesce(p_estacion, '')), '')
    )
  );

  -- 8) Respuesta
  return jsonb_build_object(
    'id_documento', v_id_documento,
    'lineas',       v_lineas,
    'impacto',      v_impacto_total
  );
end;
$$;

comment on function public.registrar_ajuste_especial(jsonb, text, text, text) is
'Registra un ajuste especial multiproducto (UT-35): cabecera + N líneas + Kardex + auditoría en una sola transacción. Valoriza con el costo promedio de todos los proveedores del producto.';

-- ---------- Comentarios de columnas ----------
comment on column public.merma.costo_unitario is
'Costo unitario aplicado: promedio de los precios de compra de todos los proveedores del producto; sin proveedores, su precio de venta.';

comment on column public.ajuste_inventario.costo_unitario is
'Costo unitario aplicado: promedio de los precios de compra de todos los proveedores del producto al momento del ajuste. NULL si no tenía proveedores.';

-- ---------- Permisos (idempotentes) ----------
revoke execute on function public.registrar_documento_merma(jsonb, text, text) from public, anon;
grant  execute on function public.registrar_documento_merma(jsonb, text, text) to authenticated;

revoke execute on function public.registrar_ajuste_especial(jsonb, text, text, text) from public, anon;
grant  execute on function public.registrar_ajuste_especial(jsonb, text, text, text) to authenticated;

notify pgrst, 'reload schema';