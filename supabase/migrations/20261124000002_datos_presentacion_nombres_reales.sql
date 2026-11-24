-- Renombra los candidatos de limpieza con datos de presentación realistas.
-- Conserva los mismos IDs, estados, auditorías y fechas de baja.

do $$
begin
  update public.proveedor
     set nombre = datos.nombre,
         contacto = datos.contacto,
         telefono = datos.telefono,
         email = datos.email,
         updated_at = now()
    from (values
      ('Demo Limpieza Proveedor 01', 'Distribuciones El Mirador S.A.C.', 'Mariana Paredes', '986700201', 'ventas@elmirador.pe'),
      ('Demo Limpieza Proveedor 02', 'Bodega y Licores San Martín', 'Diego Salazar', '986700202', 'pedidos@bodegasanmartin.pe'),
      ('Demo Limpieza Proveedor 03', 'Comercializadora Andina del Sur E.I.R.L.', 'Valeria Mendoza', '986700203', 'comercial@andinadelsur.pe'),
      ('Demo Limpieza Proveedor 04', 'Importadora La Casona S.A.C.', 'Renato Castillo', '986700204', 'contacto@lacasona.pe'),
      ('Demo Limpieza Proveedor 05', 'Mayorista Costa Verde S.R.L.', 'Camila Torres', '986700205', 'ventas@costaverde.pe')
    ) as datos(nombre_anterior, nombre, contacto, telefono, email)
   where public.proveedor.nombre = datos.nombre_anterior;

  update public.producto
     set nombre = datos.nombre,
         marca = datos.marca,
         capacidad = datos.capacidad,
         anada = datos.anada,
         updated_at = now()
    from (values
      ('Demo Limpieza Producto 01', 'Vino Tinto Valle Andino', 'Valle Andino', '750 ml', 2023),
      ('Demo Limpieza Producto 02', 'Pisco Quebranta Don Mateo', 'Don Mateo', '750 ml', 2024),
      ('Demo Limpieza Producto 03', 'Gin London Dry Premium', 'London Dry', '700 ml', 2024),
      ('Demo Limpieza Producto 04', 'Ron Reserva Caribe', 'Reserva Caribe', '750 ml', 2022),
      ('Demo Limpieza Producto 05', 'Vodka Andina Crystal', 'Andina Crystal', '750 ml', 2024),
      ('Demo Limpieza Producto 06', 'Whisky Highland Oak 12 Años', 'Highland Oak', '750 ml', 2023)
    ) as datos(nombre_anterior, nombre, marca, capacidad, anada)
   where public.producto.nombre = datos.nombre_anterior;
end;
$$;

notify pgrst, 'reload schema';
