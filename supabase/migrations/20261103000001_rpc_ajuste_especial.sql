-- =============================================================================
-- UT-35 · RPC transaccional `registrar_ajuste_especial`
--
-- Registra en una sola transacción:
--   1) La cabecera en `documento_ajuste` (usuario firmante, IP, estación,
--      impacto financiero neto, cantidad de líneas efectivas).
--   2) Una fila en `ajuste_inventario` por cada producto con diferencia ≠ 0
--      (stock_fisico - stock_teórico), guardando costo, impacto y motivo.
--   3) Una fila en `movimiento_inventario` por cada línea (entrada si el
--      ajuste es positivo, salida si es negativo), vinculada al documento
--      mediante `id_documento_ajuste` (trazabilidad de Kardex, CA 10).
--   4) La actualización de `producto.stock_actual` (con FOR UPDATE para
--      evitar condiciones de carrera con ventas/compras concurrentes).
--   5) La sincronización de la alerta de stock.
--   6) Un registro de auditoría en `auditoria` con IP, estación e impacto.
--
-- Reglas:
--   * CA 3: stock_fisico >= 0. Como el teórico nunca es negativo (constraint
--     en producto.stock_actual), un stock_fisico negativo es la única forma
--     de que "la salida supere el stock registrado". El mensaje es el texto
--     exacto del criterio.
--   * CA 4: motivo debe estar en el catálogo formal:
--       - Sobrante de Inventario
--       - Reclasificación de Código
--       - Consumo Interno / Muestras
--   * CA 6: las filas con diferencia = 0 se omiten del Kardex, de
--     ajuste_inventario y del resumen del documento. Si TODAS las filas
--     tienen diferencia 0, la operación se rechaza ("No hay diferencias para
--     aplicar") y no se crea cabecera.
--   * CA 11: la cabecera guarda id_usuario = auth.uid(), fecha = now(),
--     ip_registro, estacion e impacto_financiero. La auditoría duplica
--     IP/estación para permitir consultas sin JOIN.
--
-- Costo unitario:
--   Se toma el precio_compra más reciente de producto_proveedor para el
--   producto (por fecha_actualizacion, desempate por id_producto_proveedor).
--   Si el producto no tiene proveedor asociado, el costo queda NULL y el
--   impacto de esa fila es 0 (la UI lo muestra como "Sin costo").
--
-- Bloqueos:
--   Los productos se bloquean con FOR UPDATE en orden de id_producto
--   (idéntico patrón a registrar_entrada y registrar_venta). El orden
--   determinista reduce el riesgo de deadlock con operaciones concurrentes.
--
-- Seguridad:
--   * SECURITY DEFINER: necesita escribir en tablas con RLS.
--   * Valida auth.uid() y es_administrador() al inicio.
--   * Revocado para public/anon; otorgado a authenticated.
-- =============================================================================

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
  --    El ORDER BY usa un CASE para que un id_producto no numérico no rompa
  --    el cast (se envía al final y el try/except del cuerpo lo rechaza).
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

    -- Costo vigente: último precio de compra registrado con cualquier
    -- proveedor. Si no hay proveedor, queda NULL (UI: "Sin costo").
    select precio_compra
      into v_costo
      from public.producto_proveedor
     where id_producto = v_id_producto
     order by fecha_actualizacion desc, id_producto_proveedor desc
     limit 1;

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
  'Registra un ajuste especial multiproducto (UT-35): cabecera + N líneas + Kardex + auditoría en una sola transacción.';

revoke execute on function public.registrar_ajuste_especial(jsonb, text, text, text) from public, anon;
grant  execute on function public.registrar_ajuste_especial(jsonb, text, text, text) to authenticated;

notify pgrst, 'reload schema';