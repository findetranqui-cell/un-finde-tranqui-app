-- Pegar en Supabase > SQL Editor y ejecutar.
-- Muestra las tablas, columnas, enums y si tienen RLS activado,
-- para confirmar que coinciden con lo que espera el frontend.

select
  c.table_name  as tabla,
  c.column_name as columna,
  case when c.data_type = 'USER-DEFINED' then c.udt_name else c.data_type end as tipo,
  c.is_nullable as acepta_null,
  (select relrowsecurity from pg_class where oid = ('public.' || quote_ident(c.table_name))::regclass) as rls_activo
from information_schema.columns c
where c.table_schema = 'public'
order by c.table_name, c.ordinal_position;

-- Valores de los enums (estado_general, rol_usuario, tipo_movimiento, estado_alerta...)
select t.typname as enum, string_agg(e.enumlabel, ', ' order by e.enumsortorder) as valores
from pg_type t join pg_enum e on e.enumtypid = t.oid
join pg_namespace n on n.oid = t.typnamespace
where n.nspname = 'public'
group by t.typname;
