-- =============================================================================
-- UT-247 · Productos más vendidos en un periodo (para el dashboard)
--
-- Función de SOLO LECTURA. No toca stock, no crea movimientos, no modifica
-- nada. La usa el card "Productos más vendidos" del dashboard, que a su vez
-- alimenta el generador de compras sugeridas.
--
-- Devuelve el top N de productos por cantidad vendida en [p_desde, p_hasta],
-- incluyendo stock actual/mínimo y precio de venta para que el frontend
-- pueda pintar la pill de nivel (critico/bajo/ok) sin consultas extra.
--
-- Reglas:
--   * Cuenta solo líneas activas de ventas activas. Las líneas anuladas por
--     una edición de venta quedan con estado='anulado' y no suman.
--   * Incluye productos inactivos si tuvieron ventas en el periodo, para no
--     ocultar información histórica. El frontend decide si los muestra.
--   * Los productos sin ventas en el periodo NO aparecen (criterio 2 de la HU:
--     "productos ordenados de mayor a menor según la cantidad total vendida").
-- =============================================================================

create or replace function public.ventas_por_producto(
  p_desde  date,
  p_hasta  date,
  p_limite integer default 10
)
returns table (
  id_producto      integer,
  nombre           varchar,
  marca            varchar,
  capacidad        varchar,
  cantidad_vendida bigint,
  stock_actual     integer,
  stock_minimo     integer,
  precio_venta     numeric
)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar productos más vendidos';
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
  if p_limite is null or p_limite < 1 or p_limite > 50 then
    raise exception 'El límite debe estar entre 1 y 50';
  end if;

  return query
  select
    p.id_producto,
    p.nombre,
    p.marca,
    p.capacidad,
    sum(dv.cantidad)::bigint              as cantidad_vendida,
    p.stock_actual,
    p.stock_minimo,
    p.precio_venta
  from public.detalle_venta dv
  join public.venta v      on v.id_venta = dv.id_venta
  join public.producto p   on p.id_producto = dv.id_producto
  where dv.estado = 'activo'
    and v.estado = 'activo'
    and v.fecha_documento between p_desde and p_hasta
  group by p.id_producto, p.nombre, p.marca, p.capacidad,
           p.stock_actual, p.stock_minimo, p.precio_venta
  order by cantidad_vendida desc, p.nombre
  limit p_limite;
end;
$$;

comment on function public.ventas_por_producto(date, date, integer) is
  'Top N de productos por cantidad vendida en el periodo. Solo lectura; no modifica stock.';

revoke execute on function public.ventas_por_producto(date, date, integer) from public, anon;
grant execute on function public.ventas_por_producto(date, date, integer) to authenticated;
