-- =============================================================================
-- Seed de desarrollo — Un Finde Tranqui
-- =============================================================================

-- 1) auth.users
do $$
declare
  v_users jsonb := '[
    {"id":"00000000-0000-0000-0000-000000000001","email":"ana@unfindetranqui.pe","password":"admin123"},
    {"id":"00000000-0000-0000-0000-000000000002","email":"luis@unfindetranqui.pe","password":"user123"},
    {"id":"00000000-0000-0000-0000-000000000003","email":"maria@unfindetranqui.pe","password":"user123"},
    {"id":"00000000-0000-0000-0000-000000000004","email":"carlos@unfindetranqui.pe","password":"user123"}
  ]'::jsonb;
  u jsonb;
begin
  for u in select * from jsonb_array_elements(v_users) loop
    if not exists (select 1 from auth.users where id = (u->>'id')::uuid) then
      insert into auth.users (
        id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, email_change, email_change_token_new, recovery_token
      ) values (
        (u->>'id')::uuid,
        '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated',
        u->>'email',
        crypt(u->>'password', gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{}'::jsonb, now(), now(), '', '', '', ''
      );

      insert into auth.identities (
        id, user_id, identity_data, provider, provider_id,
        last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(),
        (u->>'id')::uuid,
        jsonb_build_object('sub', u->>'id', 'email', u->>'email'),
        'email', u->>'email', now(), now(), now()
      );
    end if;
  end loop;
end $$;

-- 2) usuario
insert into public.usuario (id_usuario, nombre, email, rol, password_hash) values
  (1, 'Ana Admin',      'ana@unfindetranqui.pe',    'administrador', 'n/a'),
  (2, 'Luis Almacén',   'luis@unfindetranqui.pe',   'almacen',       'n/a'),
  (3, 'María Caja',     'maria@unfindetranqui.pe',  'caja',          'n/a'),
  (4, 'Carlos Auditor', 'carlos@unfindetranqui.pe', 'auditor',       'n/a')
on conflict (id_usuario) do nothing;

-- 3) categoria / proveedor / producto
insert into public.categoria (id_categoria, nombre, descripcion) values
  (1, 'Vino',    'Vinos tintos, blancos y rosados'),
  (2, 'Whisky',  null),
  (3, 'Ron',     null),
  (4, 'Vodka',   null),
  (5, 'Pisco',   'Pisco peruano'),
  (6, 'Cerveza', null),
  (7, 'Gin',     null)
on conflict (id_categoria) do nothing;

insert into public.proveedor (id_proveedor, nombre, ruc, telefono, email, direccion) values
  (1, 'Distribuidora Santa Rita SAC', '20481234567', '987654321', 'ventas@santarita.pe',   'Av. Los Laureles 145, Lima'),
  (2, 'Licores del Sur EIRL',         '20556677889', '912345678', null,                    'Jr. Puno 220, Arequipa'),
  (3, 'Importaciones Andinas',        '20601122334', '956789123', 'pedidos@andinas.pe',    'Calle Los Álamos 87, Lima')
on conflict (id_proveedor) do nothing;

insert into public.producto
  (id_producto, id_categoria, nombre, marca, capacidad, anada, isc_pct, precio_venta, stock_minimo)
values
  (1,  1, 'Cabernet Sauvignon Reserva', 'Viña Santa Rita', '750 ml',     2022,  0,  42.00, 15),
  (2,  1, 'Malbec Clásico',             'Trapiche',        '750 ml',     2023,  0,  38.00, 12),
  (3,  2, 'Johnnie Walker Black',       'Johnnie Walker',  '750 ml',     2020, 10, 189.00, 10),
  (4,  3, 'Flor de Caña 7 años',        'Flor de Caña',    '750 ml',     2019, 10,  95.00, 20),
  (5,  4, 'Absolut Vodka Original',     'Absolut',         '750 ml',     2024, 10,  70.00, 15),
  (6,  5, 'Pisco Queirolo Acholado',    'Queirolo',        '700 ml',     2024,  0,  55.00, 20),
  (7,  6, 'Pilsen Callao Six Pack',     'Pilsen',          '6 x 355 ml', 2026,  0,  27.90, 24),
  (8,  1, 'Tabernero Borgoña',          'Tabernero',       '750 ml',     2025,  0,  22.50, 24),
  (9,  2, 'Chivas Regal 12',            'Chivas Regal',    '750 ml',     2014, 10, 165.00,  6),
  (10, 5, 'Pisco Portón Mosto Verde',   'Portón',          '750 ml',     2023,  0, 129.00,  8)
on conflict (id_producto) do nothing;

-- 4) serie
insert into public.serie (tipo, serie, ultimo) values
  ('venta', 'B001', 0)
on conflict (tipo, serie) do nothing;

-- 5) entradas + detalle + movimientos
insert into public.entrada
  (id_entrada, id_proveedor, id_usuario, fecha, fecha_documento,
   tipo_documento, numero_comprobante, numero_guia,
   subtotal, igv, total, observacion, ip_registro, estacion)
values
  (1, 1, 2, now() - interval '60 days', (now() - interval '60 days')::date,
   'factura', 'F001-000045', 'GR-0098',
   2408.00, 433.44, 2841.44, 'Compra inicial', '192.168.1.31', 'POS-ALMACEN-01'),
  (2, 3, 2, now() - interval '30 days', (now() - interval '30 days')::date,
   'factura', 'F005-000231', 'GR-0115',
   2630.00, 473.40, 3103.40, 'Reposición', '192.168.1.31', 'POS-ALMACEN-01')
on conflict (id_entrada) do nothing;

insert into public.detalle_entrada
  (id_detalle_entrada, id_entrada, id_producto, cantidad, precio_compra, subtotal) values
  (1, 1, 1, 30, 28.00,  840.00),
  (2, 1, 3, 10, 130.00, 1300.00),
  (3, 1, 5, 20, 45.00,  900.00),
  (4, 1, 8, 40, 14.00,  560.00),
  (5, 2, 2, 40, 24.00,  960.00),
  (6, 2, 6, 30, 36.00, 1080.00),
  (7, 2, 7, 50, 18.50,  925.00),
  (8, 2, 9,  6, 70.00,  420.00),
  (9, 2, 10, 10, 90.00, 900.00)
on conflict (id_detalle_entrada) do nothing;

insert into public.movimiento_inventario
  (id_producto, tipo, cantidad, id_entrada, motivo, id_usuario, ip, estacion, fecha)
values
  (1, 'entrada', 30, 1, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '60 days'),
  (3, 'entrada', 10, 1, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '60 days'),
  (5, 'entrada', 20, 1, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '60 days'),
  (8, 'entrada', 40, 1, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '60 days'),
  (2, 'entrada', 40, 2, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '30 days'),
  (6, 'entrada', 30, 2, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '30 days'),
  (7, 'entrada', 50, 2, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '30 days'),
  (9, 'entrada',  6, 2, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '30 days'),
  (10,'entrada', 10, 2, 'Compra a proveedor', 2, '192.168.1.31', 'POS-ALMACEN-01', now() - interval '30 days');

-- 6) ventas + detalle + movimientos
--    Venta 1: consumidor final (sin documento, sin nombre) → válida.
--    Venta 2: con DNI + nombre (cumple la nueva constraint).
insert into public.venta
  (id_venta, id_usuario, fecha, serie, correlativo,
   tipo_doc_cliente, cliente_documento, cliente_nombre, forma_pago,
   subtotal, igv, isc, total, observacion, ip_registro, estacion)
values
  (1, 3, now() - interval '20 days', 'B001', '00000001',
   null, null, null, 'efectivo',
   90.00, 16.20, 0, 106.20, 'Venta mostrador', '192.168.1.31', 'POS-CAJA-01'),
  (2, 3, now() - interval '10 days', 'B001', '00000002',
   'DNI', '70123456', 'María López Quispe', 'tarjeta',
   275.00, 49.50, 27.50, 352.00, 'Venta mostrador', '192.168.1.31', 'POS-CAJA-01')
on conflict (id_venta) do nothing;

update public.serie set ultimo = 2 where tipo = 'venta' and serie = 'B001';

insert into public.detalle_venta
  (id_detalle_venta, id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal)
values
  (1, 1, 8, 4, 22.50, 0,  90.00),
  (2, 2, 6, 5, 55.00, 0, 275.00)
on conflict (id_detalle_venta) do nothing;

insert into public.movimiento_inventario
  (id_producto, tipo, cantidad, id_venta, motivo, id_usuario, ip, estacion, fecha)
values
  (8, 'salida', 4, 1, 'Venta', 3, '192.168.1.31', 'POS-CAJA-01', now() - interval '20 days'),
  (6, 'salida', 5, 2, 'Venta', 3, '192.168.1.31', 'POS-CAJA-01', now() - interval '10 days');

-- 7) Resetear secuencias
select setval(pg_get_serial_sequence('public.usuario',         'id_usuario'),        (select max(id_usuario)        from public.usuario));
select setval(pg_get_serial_sequence('public.categoria',       'id_categoria'),      (select max(id_categoria)      from public.categoria));
select setval(pg_get_serial_sequence('public.proveedor',       'id_proveedor'),      (select max(id_proveedor)      from public.proveedor));
select setval(pg_get_serial_sequence('public.producto',        'id_producto'),       (select max(id_producto)       from public.producto));
select setval(pg_get_serial_sequence('public.entrada',         'id_entrada'),        (select max(id_entrada)        from public.entrada));
select setval(pg_get_serial_sequence('public.detalle_entrada', 'id_detalle_entrada'),(select max(id_detalle_entrada)from public.detalle_entrada));
select setval(pg_get_serial_sequence('public.venta',           'id_venta'),          (select max(id_venta)          from public.venta));
select setval(pg_get_serial_sequence('public.detalle_venta',   'id_detalle_venta'),  (select max(id_detalle_venta)  from public.detalle_venta));
