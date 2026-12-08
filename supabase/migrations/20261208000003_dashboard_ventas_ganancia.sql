-- =============================================================================
-- Ajuste de roles · Dashboard del vendedor: serie diaria de ventas y ganancia
--
-- Nueva RPC de SOLO LECTURA para la variante del dashboard del vendedor
-- (Fase 4). El vendedor no puede leer producto_proveedor por RLS (costos
-- ocultos), por eso la función es SECURITY DEFINER: calcula la ganancia en
-- la BD y devuelve únicamente agregados diarios, sin exponer precio_compra
-- ni ninguna tabla de costos.
--
-- Autorización: puede_vender() → administrador / administrador_general /
-- vendedor activos. El almacenero queda fuera (su variante usa movimientos).
--
-- Criterio de ganancia: el MISMO que panel.ts (último precio de compra por
-- fecha_actualizacion; las líneas sin costo aportan 0 pero sí suman a
-- ventas). Desempate determinista por id_producto_proveedor desc (panel.ts
-- conserva el primero recibido; aquí se fija el más reciente).
--   ventas   = sum(venta.total) de ventas activas del día
--   ganancia = sum(cobrado_linea - costo * cantidad), solo líneas con costo
--   pedidos  = cantidad de ventas activas del día
-- Los días se agrupan en America/Lima. El relleno de días en cero lo hace
-- la capa de queries en TS (Fase 3), igual que panel.ts.
-- =============================================================================

create or replace function public.dashboard_ventas_ganancia(
  p_desde date,
  p_hasta date
)
returns table (
  fecha    date,
  ventas   numeric,
  ganancia numeric,
  pedidos  bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.puede_vender() then
    raise exception 'No tienes permiso para consultar el dashboard de ventas';
  end if;

  if p_desde is null or p_hasta is null then
    raise exception 'El periodo es obligatorio';
  end if;

  if p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser mayor que la fecha hasta';
  end if;

  if p_hasta > (now() at time zone 'America/Lima')::date then
    raise exception 'La fecha hasta no puede ser futura';
  end if;

  if (p_hasta - p_desde + 1) > 90 then
    raise exception 'El periodo no puede superar 90 días';
  end if;

  return query
  with costos as (
    -- Último precio de compra por producto (mismo criterio que panel.ts).
    select distinct on (pp.id_producto)
      pp.id_producto,
      pp.precio_compra
    from public.producto_proveedor pp
    order by pp.id_producto, pp.fecha_actualizacion desc, pp.id_producto_proveedor desc
  ),
  lineas as (
    select
      (v.fecha at time zone 'America/Lima')::date as dia,
      v.id_venta,
      v.total,
      dv.cantidad,
      dv.precio_unitario,
      dv.descuento_pct,
      c.precio_compra
    from public.venta v
    join public.detalle_venta dv on dv.id_venta = v.id_venta
    left join costos c on c.id_producto = dv.id_producto
    where v.estado = 'activo'
      and dv.estado = 'activo'
      -- Límites sargables alineados al día de Lima (venta_fecha_idx).
      and v.fecha >= (p_desde::timestamp at time zone 'America/Lima')
      and v.fecha <  ((p_hasta + 1)::timestamp at time zone 'America/Lima')
  ),
  por_venta as (
    select
      l.dia,
      l.id_venta,
      max(l.total) as total_venta,
      sum(
        case
          when l.precio_compra is null then 0
          else l.precio_unitario * l.cantidad * (1 - l.descuento_pct / 100)
               - l.precio_compra * l.cantidad
        end
      ) as ganancia_venta
    from lineas l
    group by l.dia, l.id_venta
  )
  select
    pv.dia,
    round(sum(pv.total_venta), 2),
    round(sum(pv.ganancia_venta), 2),
    count(*)::bigint
  from por_venta pv
  group by pv.dia
  order by pv.dia;
end;
$$;

comment on function public.dashboard_ventas_ganancia(date, date) is
'Serie diaria (America/Lima) de ventas, ganancia bruta y pedidos para el dashboard del vendedor. SECURITY DEFINER: agrega costos sin exponer producto_proveedor al rol vendedor. Solo lectura.';

revoke execute on function public.dashboard_ventas_ganancia(date, date) from public, anon;
grant  execute on function public.dashboard_ventas_ganancia(date, date) to authenticated;

notify pgrst, 'reload schema';