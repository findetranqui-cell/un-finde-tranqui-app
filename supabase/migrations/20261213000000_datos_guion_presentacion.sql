-- Datos adicionales para el guion de presentación del MVP.
--
-- Este bloque es idempotente y solo agrega registros de demostración:
--   * candidatos inactivos con más de seis meses para UT-357;
--   * una venta histórica con un producto fuera de uso para probar UT-356.
-- No elimina ni modifica registros operativos existentes.

do $$
declare
  v_usuario uuid;
  v_categoria integer;
  v_producto integer;
  v_venta integer;
begin
  select coalesce(
    (select u.id
       from auth.users u
       join public.usuario p on p.id_usuario = u.id
      where p.rol::text in ('administrador_general', 'administrador')
        and p.estado::text = 'activo'
      order by case when p.rol::text = 'administrador_general' then 0 else 1 end,
               u.created_at
      limit 1),
    (select p.id_usuario
       from public.usuario p
      where p.rol::text in ('administrador_general', 'administrador')
        and p.estado::text = 'activo'
      order by case when p.rol::text = 'administrador_general' then 0 else 1 end,
               p.created_at
      limit 1)
  ) into v_usuario;

  select c.id_categoria
    into v_categoria
    from public.categoria c
   where c.estado::text = 'activo'
   order by c.id_categoria
   limit 1;

  if v_usuario is null or v_categoria is null then
    raise notice 'No hay administrador o categoría activa; se omiten los datos del guion.';
    return;
  end if;

  -- Proveedores inactivos para mostrar la limpieza de registros.
  insert into public.proveedor
    (nombre, ruc, direccion, contacto, telefono, email, estado)
  select v.nombre, v.ruc, v.direccion, v.contacto, v.telefono, v.email,
         'inactivo'::public.estado_general
    from (values
      ('Bodega Alto Valle S.A.C.',          '20612345671', 'Av. Los Viñedos 480, Lima',       'Augusto Jesús Condorchuá', '987650401', 'ventas@bodegaaltovalle.pe'),
      ('Distribuidora Costa Dorada S.R.L.', '20612345672', 'Jr. Las Palmeras 215, Callao',     'Lucía Salazar',             '987650402', 'pedidos@costadorada.pe'),
      ('Importadora Viñedos del Sur E.I.R.L.','20612345673','Calle Los Canelos 118, Surco',    'Ricardo Mendoza',           '987650403', 'comercial@vinedosdelsur.pe'),
      ('Comercial La Viña Peruana S.A.C.',   '20612345674', 'Av. La Marina 1540, San Miguel',   'Sofía Paredes',             '987650404', 'contacto@lavinaperuana.pe'),
      ('Mayorista Brisa del Pacífico S.A.C.','20612345675', 'Av. Néstor Gambetta 920, Callao', 'Camila Torres',             '987650405', 'ventas@brisadelpacifico.pe')
    ) as v(nombre, ruc, direccion, contacto, telefono, email)
   where not exists (
     select 1 from public.proveedor p where p.nombre = v.nombre
   );

  -- Productos inactivos para que la limpieza muestre una lista realista.
  insert into public.producto
    (id_categoria, nombre, marca, capacidad, anada,
     stock_actual, stock_minimo, precio_venta, estado)
  select v_categoria, v.nombre, v.marca, v.capacidad, v.anada,
         0, v.stock_minimo, v.precio_venta,
         'inactivo'::public.estado_general
    from (values
      ('Vino Tinto Monte Azul',       'Monte Azul',       '750 ml', 2022, 5, 46.90::numeric),
      ('Pisco Quebranta Valle Dorado','Valle Dorado',     '750 ml', 2023, 4, 58.90::numeric),
      ('Gin Botánico Reserva',        'Botánica Andina',  '700 ml', 2022, 3, 109.90::numeric),
      ('Ron Reserva del Caribe',      'Caribe Reserva',   '750 ml', 2021, 4, 129.90::numeric),
      ('Vodka Crystal de los Andes',  'Crystal Andes',    '750 ml', 2022, 5, 74.90::numeric),
      ('Whisky Highland Oak 12 Años', 'Highland Oak',     '750 ml', 2021, 3, 179.90::numeric)
    ) as v(nombre, marca, capacidad, anada, stock_minimo, precio_venta)
   where not exists (
     select 1 from public.producto p where p.nombre = v.nombre
   );

  -- La baja se fija en el pasado para superar el plazo de dos meses (y el
  -- escenario narrado de seis meses), sin cambiar updated_at posteriormente.
  insert into public.auditoria
    (tabla, id_registro, accion, id_usuario, detalle, created_at)
  select 'proveedor', p.id_proveedor, 'baja', v_usuario,
         jsonb_build_object(
           'estado_anterior', 'activo',
           'estado_nuevo', 'inactivo',
           'motivo', 'Línea comercial discontinuada'
         ),
         now() - interval '8 months'
    from public.proveedor p
   where p.nombre in (
      'Bodega Alto Valle S.A.C.',
      'Distribuidora Costa Dorada S.R.L.',
      'Importadora Viñedos del Sur E.I.R.L.',
      'Comercial La Viña Peruana S.A.C.',
      'Mayorista Brisa del Pacífico S.A.C.'
   )
     and not exists (
       select 1
         from public.auditoria a
        where a.tabla = 'proveedor'
          and a.id_registro = p.id_proveedor
          and a.accion = 'baja'
     );

  insert into public.auditoria
    (tabla, id_registro, accion, id_usuario, detalle, created_at)
  select 'producto', p.id_producto, 'baja', v_usuario,
         jsonb_build_object(
           'estado_anterior', 'activo',
           'estado_nuevo', 'inactivo',
           'motivo', 'Línea comercial discontinuada'
         ),
         now() - interval '8 months'
    from public.producto p
   where p.nombre in (
      'Vino Tinto Monte Azul',
      'Pisco Quebranta Valle Dorado',
      'Gin Botánico Reserva',
      'Ron Reserva del Caribe',
      'Vodka Crystal de los Andes',
      'Whisky Highland Oak 12 Años'
   )
     and not exists (
       select 1
         from public.auditoria a
        where a.tabla = 'producto'
          and a.id_registro = p.id_producto
          and a.accion = 'baja'
     );

  -- Boleta histórica para probar la descarga de un duplicado después de que
  -- el producto relacionado dejó de estar disponible en el catálogo.
  select p.id_producto
    into v_producto
    from public.producto p
   where p.nombre = 'Vino Tinto Valle Andino'
     and p.estado::text = 'fuera_de_uso'
   order by p.id_producto
   limit 1;

  if v_producto is not null
     and not exists (
       select 1
         from public.venta v
        where v.cliente_nombre = 'MARTEL VALENTIN BARBARA GRISELL'
          and v.fecha_documento = (current_date - interval '8 months')::date
     ) then
    insert into public.venta
      (id_usuario, fecha, fecha_documento, serie, correlativo,
       tipo_doc_cliente, cliente_documento, cliente_nombre, forma_pago,
       subtotal, igv, isc, total, observacion, estado, created_at, updated_at)
    values
      (v_usuario,
       now() - interval '8 months',
       (current_date - interval '8 months')::date,
       'B001', '00000001',
       null, null, 'MARTEL VALENTIN BARBARA GRISELL', 'efectivo',
       81.36, 14.64, 0, 96.00,
       'Venta histórica para demostración de duplicado',
       'activo', now() - interval '8 months', now() - interval '8 months');

    select v.id_venta
      into v_venta
      from public.venta v
     where v.cliente_nombre = 'MARTEL VALENTIN BARBARA GRISELL'
       and v.fecha_documento = (current_date - interval '8 months')::date
     order by v.id_venta desc
     limit 1;

    insert into public.detalle_venta
      (id_venta, id_producto, cantidad, precio_unitario,
       descuento_pct, subtotal)
    values (v_venta, v_producto, 2, 48.00, 0, 81.36);
  end if;
end;
$$;

notify pgrst, 'reload schema';
