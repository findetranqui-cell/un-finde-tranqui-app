-- Diagnóstico de solo lectura para validar que producción está lista para la app.
-- No crea, modifica ni elimina objetos o datos.

-- 1) Tablas requeridas.
with requeridas(nombre) as (
  values
    ('usuario'), ('categoria'), ('producto'), ('proveedor'),
    ('producto_proveedor'), ('movimiento_inventario'), ('merma'),
    ('ajuste_inventario'), ('alerta_stock'), ('venta'), ('detalle_venta'),
    ('secuencia_venta'), ('auditoria')
)
select r.nombre as tabla,
       to_regclass('public.' || r.nombre) is not null as existe
  from requeridas r
 order by r.nombre;

-- 2) RLS habilitado en cada tabla requerida.
with requeridas(nombre) as (
  values
    ('usuario'), ('categoria'), ('producto'), ('proveedor'),
    ('producto_proveedor'), ('movimiento_inventario'), ('merma'),
    ('ajuste_inventario'), ('alerta_stock'), ('venta'), ('detalle_venta'),
    ('secuencia_venta'), ('auditoria')
)
select r.nombre as tabla,
       coalesce(c.relrowsecurity, false) as rls_activo
  from requeridas r
  left join pg_class c
    on c.oid = to_regclass('public.' || r.nombre)
 order by r.nombre;

-- 3) Políticas de acceso.
select schemaname, tablename, policyname, cmd, roles
  from pg_policies
 where schemaname = 'public'
 order by tablename, policyname;

-- 4) Funciones usadas por autenticación y operaciones transaccionales.
select nombre, existe
  from (values
    ('public.es_administrador()',
     to_regprocedure('public.es_administrador()') is not null),
    ('public.usuario_actual_id()',
     to_regprocedure('public.usuario_actual_id()') is not null),
    ('public.usuario_registrado()',
     to_regprocedure('public.usuario_registrado()') is not null),
    ('public.registrar_movimiento(integer,text,integer,timestamptz,text,text)',
     to_regprocedure('public.registrar_movimiento(integer,text,integer,timestamptz,text,text)') is not null),
    ('public.registrar_ajuste(integer,integer,timestamptz,text,text)',
     to_regprocedure('public.registrar_ajuste(integer,integer,timestamptz,text,text)') is not null),
    ('public.registrar_venta(text,text,text,text,text,text,text,text,jsonb)',
     to_regprocedure('public.registrar_venta(text,text,text,text,text,text,text,text,jsonb)') is not null),
    ('public.editar_venta(integer,text,text,text,text,text,text,text,jsonb)',
     to_regprocedure('public.editar_venta(integer,text,text,text,text,text,text,text,jsonb)') is not null),
    ('public.anular_venta(integer,text,text,text)',
     to_regprocedure('public.anular_venta(integer,text,text,text)') is not null),
    ('public.sugerencias_compra(date,date,integer)',
     to_regprocedure('public.sugerencias_compra(date,date,integer)') is not null),
    ('public.proveedores_con_sugerencias(date,date)',
     to_regprocedure('public.proveedores_con_sugerencias(date,date)') is not null),
    ('public.ventas_por_producto(date,date,integer)',
     to_regprocedure('public.ventas_por_producto(date,date,integer)') is not null)
  ) as funciones(nombre, existe);

-- 5) Perfil administrativo: sustituye el correo por el administrador real.
select id_usuario, nombre, email, rol, estado
  from public.usuario
 where lower(email) = lower('REEMPLAZAR_CORREO_ADMIN');

-- 6) Soporte de auditoría UUID y restricciones de usuario.
select
  exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'auditoria'
       and column_name = 'id_registro_uuid'
  ) as auditoria_soporta_uuid,
  exists (
    select 1
      from pg_constraint
     where conrelid = 'public.usuario'::regclass
       and conname = 'usuario_estado_valido'
  ) as usuario_estado_valido_activo,
  to_regclass('public.usuario_email_unico') is not null as usuario_email_unico_activo;