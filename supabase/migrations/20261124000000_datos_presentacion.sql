-- Datos de presentación para el proyecto.
-- Son registros activos, idempotentes y no reemplazan datos existentes.

do $$
declare
  v_categoria integer;
begin
  select c.id_categoria
    into v_categoria
    from public.categoria c
   where c.estado::text = 'activo'
   order by c.id_categoria
   limit 1;

  if v_categoria is null then
    insert into public.categoria (nombre, descripcion, estado)
    values ('Bebidas de presentación', 'Categoría creada para los datos de demostración', 'activo')
    returning id_categoria into v_categoria;
  end if;

  insert into public.proveedor (nombre, contacto, telefono, email, estado)
  select datos.nombre, datos.contacto, datos.telefono, datos.email, 'activo'::public.estado_general
    from (values
      ('Bodega Santa Rosa S.A.C.', 'María Fernanda Rojas', '987654301', 'ventas@santarosa-demo.pe'),
      ('Distribuidora Andina de Bebidas', 'Carlos Mendoza', '987654302', 'pedidos@andina-demo.pe'),
      ('Importaciones Premium Perú', 'Lucía Salazar', '987654303', 'comercial@premium-demo.pe'),
      ('Comercial La Cava S.R.L.', 'Jorge Paredes', '987654304', 'contacto@lacava-demo.pe'),
      ('Mayorista Barranco Drinks', 'Ana Torres', '987654305', 'ventas@barranco-demo.pe')
    ) as datos(nombre, contacto, telefono, email)
   where not exists (
     select 1 from public.proveedor p where p.nombre = datos.nombre
   );

  insert into public.producto
    (id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, estado)
  select v_categoria, datos.nombre, datos.marca, datos.capacidad, datos.anada,
         datos.stock_actual, datos.stock_minimo, datos.precio_venta,
         'activo'::public.estado_general
    from (values
      ('Cabernet Reserva', 'Viña Santa Rosa', '750 ml', 2024, 18, 8, 42.90::numeric),
      ('Malbec Reserva', 'Bodega Andina', '750 ml', 2024, 7, 10, 38.50::numeric),
      ('Gin Bombay Sapphire', 'Bombay Sapphire', '750 ml', 2025, 12, 5, 119.90::numeric),
      ('Ron Zacapa 23', 'Zacapa', '750 ml', 2023, 6, 4, 159.90::numeric),
      ('Rosé Valle del Sol', 'Valle del Sol', '750 ml', 2025, 15, 6, 34.90::numeric),
      ('Whisky Glenfiddich 12', 'Glenfiddich', '700 ml', 2024, 9, 3, 189.90::numeric)
    ) as datos(nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta)
   where not exists (
     select 1 from public.producto p where p.nombre = datos.nombre
   );

  insert into public.producto_proveedor (id_producto, id_proveedor, precio_compra, fecha_actualizacion)
  select p.id_producto, pr.id_proveedor, datos.precio_compra, current_date
    from (values
      ('Cabernet Reserva', 'Bodega Santa Rosa S.A.C.', 28.50::numeric),
      ('Cabernet Reserva', 'Distribuidora Andina de Bebidas', 29.10::numeric),
      ('Malbec Reserva', 'Bodega Santa Rosa S.A.C.', 25.80::numeric),
      ('Malbec Reserva', 'Comercial La Cava S.R.L.', 26.20::numeric),
      ('Gin Bombay Sapphire', 'Importaciones Premium Perú', 82.00::numeric),
      ('Gin Bombay Sapphire', 'Mayorista Barranco Drinks', 84.50::numeric),
      ('Ron Zacapa 23', 'Importaciones Premium Perú', 112.00::numeric),
      ('Rosé Valle del Sol', 'Bodega Santa Rosa S.A.C.', 22.90::numeric),
      ('Rosé Valle del Sol', 'Comercial La Cava S.R.L.', 23.40::numeric),
      ('Whisky Glenfiddich 12', 'Importaciones Premium Perú', 137.00::numeric),
      ('Whisky Glenfiddich 12', 'Mayorista Barranco Drinks', 140.00::numeric)
    ) as datos(nombre_producto, nombre_proveedor, precio_compra)
    join public.producto p on p.nombre = datos.nombre_producto and p.estado::text = 'activo'
    join public.proveedor pr on pr.nombre = datos.nombre_proveedor and pr.estado::text = 'activo'
   on conflict (id_producto, id_proveedor) do nothing;
end;
$$;

notify pgrst, 'reload schema';
