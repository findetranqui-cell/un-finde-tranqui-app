-- UT-373: Kardex valorizado de movimientos.
-- Cada movimiento conserva el costo unitario que tenía al momento de
-- registrarse; las consultas futuras no recalculan movimientos históricos.

alter table public.movimiento_inventario
  add column if not exists costo_unitario numeric(12,2);

-- Completa costos de movimientos antiguos usando el origen que sí conserva el
-- valor histórico (compra, merma o ajuste). Los movimientos anteriores a esta
-- columna que no tengan un origen documental usan el costo vigente una sola
-- vez; los nuevos quedan protegidos por el trigger de abajo.
update public.movimiento_inventario m
   set costo_unitario = coalesce(
     (select d.precio_compra from public.detalle_entrada d
       where d.id_entrada = m.id_entrada and d.id_producto = m.id_producto limit 1),
     (select me.costo_unitario from public.merma me
       where me.id_documento_merma = m.id_documento_merma and me.id_producto = m.id_producto limit 1),
     (select ai.costo_unitario from public.ajuste_inventario ai
       where ai.id_documento = m.id_documento_ajuste and ai.id_producto = m.id_producto limit 1),
     public.costo_vigente_producto(m.id_producto)
   )
 where m.costo_unitario is null;

create or replace function public.asignar_costo_movimiento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.costo_unitario is null then
    new.costo_unitario := coalesce(
      (select d.precio_compra from public.detalle_entrada d
        where d.id_entrada = new.id_entrada and d.id_producto = new.id_producto limit 1),
      (select me.costo_unitario from public.merma me
        where me.id_documento_merma = new.id_documento_merma and me.id_producto = new.id_producto limit 1),
      (select ai.costo_unitario from public.ajuste_inventario ai
        where ai.id_documento = new.id_documento_ajuste and ai.id_producto = new.id_producto limit 1),
      public.costo_vigente_producto(new.id_producto)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists movimiento_asignar_costo on public.movimiento_inventario;
create trigger movimiento_asignar_costo
  before insert on public.movimiento_inventario
  for each row execute function public.asignar_costo_movimiento();

create or replace function public.proteger_costo_movimiento()
returns trigger
language plpgsql
as $$
begin
  if old.costo_unitario is distinct from new.costo_unitario then
    raise exception 'El costo unitario histórico del Kardex no se puede modificar';
  end if;
  return new;
end;
$$;

drop trigger if exists movimiento_costo_inmutable on public.movimiento_inventario;
create trigger movimiento_costo_inmutable
  before update on public.movimiento_inventario
  for each row execute function public.proteger_costo_movimiento();

create or replace function public.consultar_kardex_producto(
  p_id_producto integer,
  p_desde date default null,
  p_hasta date default null
)
returns table (
  id_movimiento integer,
  fecha timestamptz,
  numero_documento text,
  detalle_motivo text,
  entrada integer,
  salida integer,
  saldo_fisico bigint,
  costo_unitario numeric,
  saldo_valorizado numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar el Kardex';
  end if;
  if p_id_producto is null or not exists (select 1 from public.producto where id_producto = p_id_producto) then
    raise exception 'El producto seleccionado no existe';
  end if;
  if p_desde is not null and p_hasta is not null and p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser posterior a la fecha hasta';
  end if;
  return query
  with base as (
    select
      m.id_movimiento,
      m.fecha,
      m.tipo::text as tipo,
      m.cantidad,
      coalesce(m.costo_unitario, 0)::numeric as costo,
      case
        when m.id_entrada is not null then
          'Compra - ' || coalesce(pr.nombre, 'Proveedor')
        when m.id_venta is not null then 'Venta comercial'
        else m.motivo
      end::text as detalle,
      case
        when m.id_entrada is not null then nullif(concat_ws('-', e.serie, e.numero), '')
        when m.id_venta is not null then nullif(concat_ws('-', ve.serie, ve.correlativo), '')
        when m.id_documento_merma is not null then 'MER-' || lpad(m.id_documento_merma::text, 6, '0')
        when m.id_documento_ajuste is not null then 'AJU-' || lpad(m.id_documento_ajuste::text, 6, '0')
        else 'MOV-' || lpad(m.id_movimiento::text, 6, '0')
      end::text as documento
    from public.movimiento_inventario m
    left join public.entrada e on e.id_entrada = m.id_entrada
    left join public.proveedor pr on pr.id_proveedor = e.id_proveedor
    left join public.venta ve on ve.id_venta = m.id_venta
    where m.id_producto = p_id_producto
  ), calculado as (
    select
      b.*,
      sum(case when b.tipo = 'entrada' then b.cantidad else -b.cantidad end)
        over (order by b.fecha, b.id_movimiento rows between unbounded preceding and current row) as saldo,
      sum(case when b.tipo = 'entrada' then b.cantidad * b.costo else -b.cantidad * b.costo end)
        over (order by b.fecha, b.id_movimiento rows between unbounded preceding and current row) as valorizado
    from base b
  )
  select
    c.id_movimiento,
    c.fecha,
    c.documento,
    c.detalle,
    case when c.tipo = 'entrada' then c.cantidad else 0 end,
    case when c.tipo = 'salida' then c.cantidad else 0 end,
    c.saldo,
    c.costo,
    round(c.valorizado, 2)
  from calculado c
  where (p_desde is null or c.fecha >= (p_desde::timestamp at time zone 'America/Lima'))
    and (p_hasta is null or c.fecha < ((p_hasta::timestamp + interval '1 day') at time zone 'America/Lima'))
  order by c.fecha, c.id_movimiento;
end;
$$;

comment on function public.consultar_kardex_producto(integer, date, date) is
  'Consulta el Kardex valorizado de un producto con saldos secuenciales e historial de costos inmutable.';

revoke execute on function public.consultar_kardex_producto(integer, date, date) from public, anon;
grant execute on function public.consultar_kardex_producto(integer, date, date) to authenticated;
notify pgrst, 'reload schema';
