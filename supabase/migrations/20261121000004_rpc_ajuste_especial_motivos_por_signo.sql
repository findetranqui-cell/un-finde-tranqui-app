-- =============================================================================
-- UT-35 · Motivos de ajuste dinámicos según el signo de la diferencia
--
-- Reemplaza el cuerpo de `registrar_ajuste_especial` (ya valoriza con el
-- costo promedio de todos los proveedores desde 20261121000000).
--
-- Cambio funcional:
--   * El catálogo de motivos pasa a depender del signo de
--     (stock_fisico - stock_anterior):
--       sobrante (+) → Sobrante de Inventario, Devolución de cliente no
--                      registrada, Reclasificación de Código, Error de
--                      registro previo.
--       faltante (−) → Faltante de Inventario, Consumo Interno / Muestras,
--                      Merma no registrada, Reclasificación de Código,
--                      Error de registro previo.
--   * La validación del motivo se mueve DESPUÉS de calcular la diferencia
--     (con el producto ya bloqueado). Las filas con diferencia 0 omiten la
--     validación de motivo, alineado con CA 6 (se descartan del Kardex).
--   * Los arrays SQL deben ser copia literal de los catálogos TS en
--     `src/lib/validations.ts` (MOTIVOS_AJUSTE_SOBRANTE / FALTANTE).
--
-- Sin cambios en: bloqueos FOR UPDATE ordenados, costo promedio, cabecera,
-- Kardex, auditoría ni respuesta.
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
  v_usuario           uuid := auth.uid();
  v_id_documento      integer;
  v_item              jsonb;
  v_items_calculados  jsonb := '[]'::jsonb;
  v_id_producto       integer;
  v_stock_fisico      integer;
  v_motivo            text;
  v_stock_actual      integer;
  v_estado            public.estado_general;
  v_costo             numeric(10,2);
  v_diferencia        integer;
  v_impacto           numeric(12,2);
  v_impacto_total     numeric(12,2) := 0;
  v_lineas            integer := 0;
  v_productos         integer[] := '{}'::integer[];
  v_id_ajuste         integer;
  v_id_movimiento     integer;
  v_motivos_sobrante  constant text[] := array[
    'Sobrante de Inventario',
    'Devolución de cliente no registrada',
    'Reclasificación de Código',
    'Error de registro previo'
  ];
  v_motivos_faltante  constant text[] := array[
    'Faltante de Inventario',
    'Consumo Interno / Muestras',
    'Merma no registrada',
    'Reclasificación de Código',
    'Error de registro previo'
  ];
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

    -- Costo promedio de todos los proveedores (20261121000000).
    v_costo := public.costo_promedio_producto(v_id_producto);

    v_diferencia := v_stock_fisico - v_stock_actual;

    -- Motivo según el signo. Las filas sin diferencia no exigen motivo
    -- (CA 6: se omiten del Kardex y del documento).
    if v_diferencia > 0 and not (v_motivo = any(v_motivos_sobrante)) then
      raise exception 'Debe seleccionar un motivo de ajuste válido para cada producto afectado';
    elsif v_diferencia < 0 and not (v_motivo = any(v_motivos_faltante)) then
      raise exception 'Debe seleccionar un motivo de ajuste válido para cada producto afectado';
    end if;

    v_impacto := coalesce(v_costo, 0) * v_diferencia;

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
'Registra un ajuste especial multiproducto (UT-35): cabecera + N líneas + Kardex + auditoría en una sola transacción. Valoriza con el costo promedio de todos los proveedores y valida el motivo contra el catálogo del signo de la diferencia (sobrante/faltante); las filas sin diferencia omiten motivo.';

revoke execute on function public.registrar_ajuste_especial(jsonb, text, text, text) from public, anon;
grant  execute on function public.registrar_ajuste_especial(jsonb, text, text, text) to authenticated;

notify pgrst, 'reload schema';