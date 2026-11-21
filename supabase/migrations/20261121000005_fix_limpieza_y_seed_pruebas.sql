-- UT-357: corrección del ordenamiento de candidatos y datos controlados para QA.
-- Los registros de prueba son inactivos, no tienen movimientos ni relaciones
-- comerciales y quedan identificados con el prefijo UT357.

create or replace function public.candidatos_limpieza_registros(
  p_meses integer default 2
)
returns table (
  tipo text,
  id_registro integer,
  nombre text,
  detalle text,
  fecha_baja timestamptz,
  dias_inactivo integer,
  motivo text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limite timestamptz;
begin
  if auth.uid() is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar la limpieza de registros';
  end if;
  if p_meses is null or p_meses < 1 or p_meses > 24 then
    raise exception 'El plazo debe estar entre 1 y 24 meses';
  end if;
  v_limite := now() - make_interval(months => p_meses);

  return query
  select c.tipo, c.id_registro, c.nombre, c.detalle, c.fecha_baja, c.dias_inactivo, c.motivo
  from (
    select
      'producto'::text as tipo,
      p.id_producto as id_registro,
      p.nombre::text as nombre,
      concat_ws(' · ', p.marca, p.capacidad) as detalle,
      a.created_at as fecha_baja,
      floor(extract(epoch from (now() - a.created_at)) / 86400)::integer as dias_inactivo,
      nullif(a.detalle->>'motivo', '') as motivo
    from public.producto p
    join lateral (
      select au.created_at, au.detalle
        from public.auditoria au
       where au.tabla = 'producto'
         and au.id_registro = p.id_producto
         and au.accion = 'baja'
       order by au.created_at desc
       limit 1
    ) a on true
    where p.estado::text = 'inactivo'
      and a.created_at < v_limite

    union all

    select
      'proveedor'::text as tipo,
      pr.id_proveedor as id_registro,
      pr.nombre::text as nombre,
      concat_ws(' · ', nullif(pr.email, ''), nullif(pr.telefono, '')) as detalle,
      a.created_at as fecha_baja,
      floor(extract(epoch from (now() - a.created_at)) / 86400)::integer as dias_inactivo,
      nullif(a.detalle->>'motivo', '') as motivo
    from public.proveedor pr
    join lateral (
      select au.created_at, au.detalle
        from public.auditoria au
       where au.tabla = 'proveedor'
         and au.id_registro = pr.id_proveedor
         and au.accion = 'baja'
       order by au.created_at desc
       limit 1
    ) a on true
    where pr.estado::text = 'inactivo'
      and a.created_at < v_limite
  ) c
  order by c.fecha_baja asc, c.tipo, c.id_registro;
end;
$$;

revoke execute on function public.candidatos_limpieza_registros(integer) from public, anon;
grant execute on function public.candidatos_limpieza_registros(integer) to authenticated;

do $$
declare
  v_usuario uuid;
  v_categoria integer;
begin
  select coalesce(
    (select u.id from auth.users u where u.email = 'admin@unfindetranqui.pe' limit 1),
    (select u.id_usuario from public.usuario u where u.rol::text = 'administrador' and u.estado::text = 'activo' limit 1)
  ) into v_usuario;
  select c.id_categoria into v_categoria from public.categoria c order by c.id_categoria limit 1;

  if v_usuario is null then
    raise exception 'No se encontró un usuario administrador para auditar los datos UT357';
  end if;
  if v_categoria is null then
    raise exception 'No se encontró una categoría para los productos de prueba UT357';
  end if;

  insert into public.proveedor (nombre, contacto, telefono, email, estado)
  select v.nombre, 'QA UT357', v.telefono, v.email, 'inactivo'::public.estado_general
  from (values
    ('UT357 Proveedor Prueba 01', '900000101', 'ut357-proveedor-01@example.com'),
    ('UT357 Proveedor Prueba 02', '900000102', 'ut357-proveedor-02@example.com'),
    ('UT357 Proveedor Prueba 03', '900000103', 'ut357-proveedor-03@example.com'),
    ('UT357 Proveedor Prueba 04', '900000104', 'ut357-proveedor-04@example.com'),
    ('UT357 Proveedor Prueba 05', '900000105', 'ut357-proveedor-05@example.com')
  ) as v(nombre, telefono, email)
  where not exists (select 1 from public.proveedor p where p.nombre = v.nombre);

  insert into public.producto
    (id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, estado)
  select v_categoria, v.nombre, 'UT357 QA', v.capacidad, 2026, 0, 0, 1.00, 'inactivo'::public.estado_general
  from (values
    ('UT357 Producto Prueba 01', '750 ml'),
    ('UT357 Producto Prueba 02', '700 ml'),
    ('UT357 Producto Prueba 03', '1 L'),
    ('UT357 Producto Prueba 04', '355 ml'),
    ('UT357 Producto Prueba 05', '500 ml'),
    ('UT357 Producto Prueba 06', '750 ml')
  ) as v(nombre, capacidad)
  where not exists (select 1 from public.producto p where p.nombre = v.nombre);

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
  select 'proveedor', p.id_proveedor, 'baja', v_usuario,
    jsonb_build_object('estado_anterior', 'activo', 'estado_nuevo', 'inactivo', 'motivo', 'Datos de prueba UT357'),
    now() - interval '3 months'
  from public.proveedor p
  where p.nombre like 'UT357 Proveedor Prueba %'
    and p.estado::text = 'inactivo'
    and not exists (select 1 from public.auditoria a where a.tabla = 'proveedor' and a.id_registro = p.id_proveedor and a.accion = 'baja');

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
  select 'producto', p.id_producto, 'baja', v_usuario,
    jsonb_build_object('estado_anterior', 'activo', 'estado_nuevo', 'inactivo', 'motivo', 'Datos de prueba UT357'),
    now() - interval '3 months'
  from public.producto p
  where p.nombre like 'UT357 Producto Prueba %'
    and p.estado::text = 'inactivo'
    and not exists (select 1 from public.auditoria a where a.tabla = 'producto' and a.id_registro = p.id_producto and a.accion = 'baja');
end;
$$;

notify pgrst, 'reload schema';
