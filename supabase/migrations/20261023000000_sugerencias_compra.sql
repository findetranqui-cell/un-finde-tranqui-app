-- =============================================================================
-- UT-247 · Sugerencias de compra según productos más vendidos
--
-- Dos funciones de SOLO LECTURA. No crean tablas, no modifican stock, no
-- generan movimientos. La compra real se sigue haciendo con el endpoint
-- existente POST /api/entradas (RPC registrar_entrada).
--
-- Decisiones aplicadas:
--   * Una compra = un proveedor. El frontend elige proveedor y luego productos.
--   * Solo aparecen productos con stock_actual <= stock_minimo y con ventas
--     en el periodo (criterios 2 y 3 de la HU).
--   * cantidad_sugerida = GREATEST(minimo - actual + vendida, 1), editable
--     después en el formulario.
--   * Sin trazabilidad extra en `entrada`: la compra queda como una compra
--     normal (decisión del usuario).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Proveedores que tienen al menos un producto bajo mínimo con ventas en
--    el periodo. Sirve para poblar el selector de proveedor del generador.
--    Se ordena por cantidad de productos sugeridos (desc) para que el
--    frontend pueda preseleccionar el proveedor más relevante.
-- -----------------------------------------------------------------------------
create or replace function public.proveedores_con_sugerencias(
  p_desde date,
  p_hasta date
)
returns table (
  id_proveedor    integer,
  nombre          varchar,
  productos_count bigint
)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar sugerencias de compra';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'El periodo es obligatorio';
  end if;
  if p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser mayor que la fecha hasta';
  end if;
  if p_hasta > current_date then
    raise exception 'La fecha hasta no puede ser futura';
  end if;

  return query
  with ventas_periodo as (
    select dv.id_producto, sum(dv.cantidad)::bigint as cantidad_vendida
      from public.detalle_venta dv
      join public.venta v on v.id_venta = dv.id_venta
     where dv.estado = 'activo'
       and v.estado = 'activo'
       and v.fecha_documento between p_desde and p_hasta
     group by dv.id_producto
  )
  select
    prov.id_proveedor,
    prov.nombre,
    count(distinct p.id_producto)::bigint as productos_count
  from public.proveedor prov
  join public.producto_proveedor pp on pp.id_proveedor = prov.id_proveedor
  join public.producto p on p.id_producto = pp.id_producto
  join ventas_periodo vp on vp.id_producto = p.id_producto
  where prov.estado = 'activo'
    and p.estado = 'activo'
    and p.stock_actual <= p.stock_minimo
    and vp.cantidad_vendida > 0
  group by prov.id_proveedor, prov.nombre
  order by productos_count desc, prov.nombre;
end;
$$;

comment on function public.proveedores_con_sugerencias(date, date) is
  'Proveedores activos con al menos un producto bajo mínimo y ventas en el periodo. Ordenado por productos sugeridos.';

-- -----------------------------------------------------------------------------
-- 2) Productos sugeridos de UN proveedor en el periodo.
--    Devuelve cantidad_vendida, stock, mínimo, cantidad sugerida y precio de
--    compra de referencia (producto_proveedor.precio_compra).
-- -----------------------------------------------------------------------------
create or replace function public.sugerencias_compra(
  p_desde        date,
  p_hasta        date,
  p_id_proveedor integer
)
returns table (
  id_producto       integer,
  nombre            varchar,
  capacidad         varchar,
  stock_actual      integer,
  stock_minimo      integer,
  cantidad_vendida  bigint,
  cantidad_sugerida integer,
  precio_compra     numeric
)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar sugerencias de compra';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'El periodo es obligatorio';
  end if;
  if p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser mayor que la fecha hasta';
  end if;
  if p_hasta > current_date then
    raise exception 'La fecha hasta no puede ser futura';
  end if;
  if p_id_proveedor is null or not exists (
    select 1 from public.proveedor
     where id_proveedor = p_id_proveedor and estado = 'activo'
  ) then
    raise exception 'El proveedor no existe o está inactivo';
  end if;

  return query
  with ventas_periodo as (
    select dv.id_producto, sum(dv.cantidad)::bigint as cantidad_vendida
      from public.detalle_venta dv
      join public.venta v on v.id_venta = dv.id_venta
     where dv.estado = 'activo'
       and v.estado = 'activo'
       and v.fecha_documento between p_desde and p_hasta
     group by dv.id_producto
  )
  select
    p.id_producto,
    p.nombre,
    p.capacidad,
    p.stock_actual,
    p.stock_minimo,
    vp.cantidad_vendida,
    greatest(p.stock_minimo - p.stock_actual + vp.cantidad_vendida, 1)::integer as cantidad_sugerida,
    pp.precio_compra
  from public.producto p
  join public.producto_proveedor pp on pp.id_producto = p.id_producto
  join public.proveedor prov on prov.id_proveedor = pp.id_proveedor
  join ventas_periodo vp on vp.id_producto = p.id_producto
  where pp.id_proveedor = p_id_proveedor
    and prov.estado = 'activo'
    and p.estado = 'activo'
    and p.stock_actual <= p.stock_minimo
    and vp.cantidad_vendida > 0
  order by vp.cantidad_vendida desc, p.nombre;
end;
$$;

comment on function public.sugerencias_compra(date, date, integer) is
  'Productos de un proveedor con stock <= mínimo y ventas en el periodo. Cantidad sugerida editable en el formulario.';

-- -----------------------------------------------------------------------------
-- Permisos: solo usuarios autenticados.
-- -----------------------------------------------------------------------------
revoke execute on function public.proveedores_con_sugerencias(date, date) from public, anon;
revoke execute on function public.sugerencias_compra(date, date, integer) from public, anon;
grant execute on function public.proveedores_con_sugerencias(date, date) to authenticated;
grant execute on function public.sugerencias_compra(date, date, integer) to authenticated;
