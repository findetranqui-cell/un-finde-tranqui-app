-- Repara instalaciones donde la migración de ventas quedó aplicada sin la
-- función de consulta del cupo de anulaciones.
-- La operación es idempotente y no modifica ventas ni anulaciones existentes.

create or replace function public.estadisticas_anulaciones_mes(
  p_id_usuario uuid,
  p_mes        date default null
)
returns table (
  mes               text,
  total_usuario     bigint,
  anuladas_usuario  bigint,
  cupo_usuario      bigint,
  total_global      bigint,
  anuladas_global   bigint,
  cupo_global       bigint,
  puede_anular      boolean,
  restantes_usuario integer,
  restantes_global  integer
)
language sql stable security invoker
set search_path = public
as $$
  with base as (
    select
      count(*) filter (where v.id_usuario = p_id_usuario) as total_u,
      count(*) filter (where v.id_usuario = p_id_usuario and v.estado = 'anulado') as anuladas_u,
      count(*) as total_g,
      count(*) filter (where v.estado = 'anulado') as anuladas_g,
      coalesce(
        to_char(p_mes, 'YYYY-MM'),
        to_char(now() at time zone 'America/Lima', 'YYYY-MM')
      ) as mes_txt
    from public.venta v
    where to_char(v.fecha_documento, 'YYYY-MM') = coalesce(
      to_char(p_mes, 'YYYY-MM'),
      to_char(now() at time zone 'America/Lima', 'YYYY-MM')
    )
  ),
  cupos as (
    select
      b.total_u,
      b.anuladas_u,
      case when b.total_u = 0 then 0::bigint
           else greatest(1::bigint, floor(b.total_u * 0.30)::bigint)
      end as cupo_u,
      b.total_g,
      b.anuladas_g,
      case when b.total_g = 0 then 0::bigint
           else greatest(1::bigint, floor(b.total_g * 0.30)::bigint)
      end as cupo_g,
      b.mes_txt
    from base b
  )
  select
    c.mes_txt,
    c.total_u,
    c.anuladas_u,
    c.cupo_u,
    c.total_g,
    c.anuladas_g,
    c.cupo_g,
    (c.total_g = 0)
      or ((c.anuladas_u + 1 <= c.cupo_u) and (c.anuladas_g + 1 <= c.cupo_g)),
    greatest(0::bigint, c.cupo_u - c.anuladas_u)::integer,
    greatest(0::bigint, c.cupo_g - c.anuladas_g)::integer
  from cupos c;
$$;

comment on function public.estadisticas_anulaciones_mes(uuid, date) is
  'Cupo de anulaciones del mes: por usuario y global, con floor mínimo de 1.';

revoke execute on function public.estadisticas_anulaciones_mes(uuid, date) from public, anon;
grant execute on function public.estadisticas_anulaciones_mes(uuid, date) to authenticated;
