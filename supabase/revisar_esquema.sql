-- =============================================================================
-- Utilidad de inspección (ejecutar a mano en SQL Editor o psql).
-- No forma parte del flujo de migraciones.
--
-- Muestra: tablas, columnas, tipos, nulabilidad, valor por defecto y si
-- tienen RLS activo. Al final lista los valores de los enums.
-- =============================================================================

-- 1) Columnas por tabla
select
  c.table_name                                                        as tabla,
  c.ordinal_position                                                  as pos,
  c.column_name                                                       as columna,
  case when c.data_type = 'USER-DEFINED' then c.udt_name
       else c.data_type end                                           as tipo,
  c.is_nullable                                                       as acepta_null,
  c.column_default                                                    as por_defecto,
  coalesce(
    (select relrowsecurity
       from pg_class
      where oid = ('public.' || quote_ident(c.table_name))::regclass),
    false
  )                                                                    as rls_activo
from information_schema.columns c
where c.table_schema = 'public'
order by c.table_name, c.ordinal_position;

-- 2) Valores de los enums
select
  t.typname                                 as enum,
  string_agg(e.enumlabel, ', ' order by e.enumsortorder) as valores
from pg_type t
join pg_enum e on e.enumtypid = t.oid
join pg_namespace n on n.oid = t.typnamespace
where n.nspname = 'public'
group by t.typname
order by t.typname;

-- 3) Políticas RLS por tabla
select
  schemaname     as esquema,
  tablename      as tabla,
  policyname     as politica,
  cmd            as operacion,
  roles          as para_roles
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 4) Triggers activos
select
  event_object_table  as tabla,
  trigger_name        as trigger,
  action_timing       as cuando,
  event_manipulation  as evento
from information_schema.triggers
where trigger_schema = 'public'
order by event_object_table, trigger_name;
