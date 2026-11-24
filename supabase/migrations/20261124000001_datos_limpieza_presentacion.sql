-- Datos de presentación para probar UT-357 (limpieza de registros).
-- Todos quedan inactivos y con una baja de tres meses de antigüedad.

do $$
declare
  v_usuario uuid;
  v_categoria integer;
begin
  select coalesce(
    (select u.id from auth.users u where u.email = 'admin@unfindetranqui.pe' limit 1),
    (select u.id_usuario from public.usuario u where u.rol::text = 'administrador' and u.estado::text = 'activo' limit 1)
  ) into v_usuario;

  select c.id_categoria into v_categoria
    from public.categoria c
   where c.estado::text = 'activo'
   order by c.id_categoria
   limit 1;

  if v_usuario is null then
    raise exception 'No se encontró un administrador para los datos de limpieza de presentación';
  end if;
  if v_categoria is null then
    raise exception 'No se encontró una categoría activa para los datos de limpieza de presentación';
  end if;

  insert into public.proveedor (nombre, contacto, telefono, email, estado)
  select datos.nombre, datos.contacto, datos.telefono, datos.email, 'inactivo'::public.estado_general
    from (values
      ('Demo Limpieza Proveedor 01', 'Contacto Demo 01', '986700101', 'limpieza-proveedor-01@example.com'),
      ('Demo Limpieza Proveedor 02', 'Contacto Demo 02', '986700102', 'limpieza-proveedor-02@example.com'),
      ('Demo Limpieza Proveedor 03', 'Contacto Demo 03', '986700103', 'limpieza-proveedor-03@example.com'),
      ('Demo Limpieza Proveedor 04', 'Contacto Demo 04', '986700104', 'limpieza-proveedor-04@example.com'),
      ('Demo Limpieza Proveedor 05', 'Contacto Demo 05', '986700105', 'limpieza-proveedor-05@example.com')
    ) as datos(nombre, contacto, telefono, email)
   where not exists (
     select 1 from public.proveedor p where p.nombre = datos.nombre
   );

  insert into public.producto
    (id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, estado)
  select v_categoria, datos.nombre, 'Demo Limpieza', datos.capacidad, 2024, 0, 0, 1.00, 'inactivo'::public.estado_general
    from (values
      ('Demo Limpieza Producto 01', '750 ml'),
      ('Demo Limpieza Producto 02', '700 ml'),
      ('Demo Limpieza Producto 03', '1 L'),
      ('Demo Limpieza Producto 04', '355 ml'),
      ('Demo Limpieza Producto 05', '500 ml'),
      ('Demo Limpieza Producto 06', '750 ml')
    ) as datos(nombre, capacidad)
   where not exists (
     select 1 from public.producto p where p.nombre = datos.nombre
   );

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
  select 'proveedor', p.id_proveedor, 'baja', v_usuario,
         jsonb_build_object('estado_anterior', 'activo', 'estado_nuevo', 'inactivo', 'motivo', 'Datos de presentación UT357'),
         now() - interval '3 months'
    from public.proveedor p
   where p.nombre like 'Demo Limpieza Proveedor %'
     and p.estado::text = 'inactivo'
     and not exists (
       select 1 from public.auditoria a
        where a.tabla = 'proveedor' and a.id_registro = p.id_proveedor and a.accion = 'baja'
     );

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
  select 'producto', p.id_producto, 'baja', v_usuario,
         jsonb_build_object('estado_anterior', 'activo', 'estado_nuevo', 'inactivo', 'motivo', 'Datos de presentación UT357'),
         now() - interval '3 months'
    from public.producto p
   where p.nombre like 'Demo Limpieza Producto %'
     and p.estado::text = 'inactivo'
     and not exists (
       select 1 from public.auditoria a
        where a.tabla = 'producto' and a.id_registro = p.id_producto and a.accion = 'baja'
     );
end;
$$;

notify pgrst, 'reload schema';
