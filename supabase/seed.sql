-- =============================================================================
-- Datos iniciales (seed) — Un Finde Tranqui
--
-- Se ejecuta automáticamente después de las migraciones con `supabase db reset`.
-- SOLO PARA DESARROLLO LOCAL. No se aplica en proyectos hosted salvo que se
-- ejecute explícitamente `supabase db push --include-seed`.
--
-- Contenido (en orden de dependencias):
--   1) Categorías base.
--   2) Proveedores.
--   3) Productos (con stock y precios variados).
--   4) Relaciones producto ↔ proveedor.
--   5) Usuario administrador de desarrollo (email + contraseña conocidos).
--   6) Movimientos de inventario (últimos 14 días).
--   7) Mermas.
--   8) Ajustes de inventario.
--   9) Alertas de stock (vía sincronizar_alerta_stock()).
--
-- Todos los bloques son idempotentes: si vuelves a ejecutar el seed, no
-- duplica nada.
--
-- En producción, el primer admin se crea desde Studio → Authentication → Users
-- (ver supabase/README.md, sección "Usuarios y autenticación").
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Categorías base
-- -----------------------------------------------------------------------------
insert into public.categoria (nombre, descripcion, estado)
select v.nombre, v.descripcion, v.estado
from (values
  ('Vino',    'Vinos tintos, blancos y rosados', 'activo'::public.estado_general),
  ('Whisky',  null,                                'activo'::public.estado_general),
  ('Ron',     null,                                'activo'::public.estado_general),
  ('Vodka',   null,                                'activo'::public.estado_general),
  ('Pisco',   'Pisco peruano',                     'activo'::public.estado_general),
  ('Cerveza', null,                                'activo'::public.estado_general)
) as v(nombre, descripcion, estado)
where not exists (select 1 from public.categoria);

-- -----------------------------------------------------------------------------
-- 2) Proveedores
-- -----------------------------------------------------------------------------
insert into public.proveedor (nombre, ruc, direccion, contacto, telefono, email, estado)
select v.nombre, v.ruc, v.direccion, v.contacto, v.telefono, v.email, v.estado
from (values
  ('Distribuidora Santa Rita SAC', '20481234567', 'Av. Los Laureles 145, Lima', 'Carlos Ruiz',  '987654321', 'ventas@santarita.pe',    'activo'::public.estado_general),
  ('Licores del Sur EIRL',         '20556677889', 'Jr. Puno 220, Arequipa',      'María Torres', '912345678', null,                     'activo'::public.estado_general),
  ('Importaciones Andinas',        '20601122334', 'Calle Los Álamos 87, Lima',   null,           '956789123', 'pedidos@andinas.pe',     'activo'::public.estado_general),
  ('Bodega Viñas del Norte',       '20709988776', 'Av. Javier Prado 890, Lima',  'Pedro Salas',  '944111222', 'contacto@vinasnorte.pe', 'activo'::public.estado_general)
) as v(nombre, ruc, direccion, contacto, telefono, email, estado)
where not exists (select 1 from public.proveedor);

-- -----------------------------------------------------------------------------
-- 3) Productos
--
-- Catálogo inicial con stock variado a propósito: algunos por encima del mínimo,
-- otros justo en el mínimo y otros muy por debajo (para que el dashboard muestre
-- alertas y la tabla de reposición tenga contenido).
-- -----------------------------------------------------------------------------
insert into public.producto
  (id_categoria, nombre, marca, capacidad, anada,
   stock_actual, stock_minimo, precio_venta, estado)
select
  (select id_categoria from public.categoria where nombre = v.categoria),
  v.nombre, v.marca, v.capacidad, v.anada,
  v.stock_actual, v.stock_minimo, v.precio_venta, v.estado
from (values
  ('Vino',    'Cabernet Sauvignon Reserva', 'Viña Santa Rita', '750 ml',      2022,  8, 15, 42.00, 'activo'::public.estado_general),
  ('Whisky',  'Johnnie Walker Black',       'Johnnie Walker',  '750 ml',      2020,  4, 10, 189.00, 'activo'::public.estado_general),
  ('Ron',     'Flor de Caña 7 años',        'Flor de Caña',    '750 ml',      2019, 12, 20, 95.00, 'activo'::public.estado_general),
  ('Vodka',   'Absolut Vodka Original',     'Absolut',         '750 ml',      2024, 24, 15, 70.00, 'activo'::public.estado_general),
  ('Pisco',   'Pisco Queirolo Acholado',    'Queirolo',        '700 ml',      2024, 31, 20, 55.00, 'activo'::public.estado_general),
  ('Vino',    'Malbec Clásico',             'Trapiche',        '750 ml',      2023, 36, 12, 38.00, 'activo'::public.estado_general),
  ('Cerveza', 'Pilsen Callao Six Pack',     'Pilsen',          '6 x 355 ml',  2026, 48, 24, 27.90, 'activo'::public.estado_general),
  ('Whisky',  'Chivas Regal 12',            'Chivas Regal',    '750 ml',      2014,  9,  6, 165.00, 'activo'::public.estado_general),
  ('Ron',     'Cartavio Black',             'Cartavio',        '750 ml',      2023, 18, 10, 39.90, 'activo'::public.estado_general),
  ('Pisco',   'Pisco Portón Mosto Verde',   'Portón',          '750 ml',      2023,  7,  8, 129.00, 'activo'::public.estado_general),
  ('Vodka',   'Smirnoff Red',               'Smirnoff',        '700 ml',      2025, 22, 12, 45.00, 'activo'::public.estado_general),
  ('Vino',    'Tabernero Borgoña',          'Tabernero',       '750 ml',      2025, 60, 24, 22.50, 'activo'::public.estado_general),
  ('Whisky',  'Beefeater London Dry',       'Beefeater',       '700 ml',      2022,  0,  4, 99.00, 'inactivo'::public.estado_general)
) as v(categoria, nombre, marca, capacidad, anada,
       stock_actual, stock_minimo, precio_venta, estado)
where not exists (select 1 from public.producto);

-- -----------------------------------------------------------------------------
-- 4) Relaciones producto ↔ proveedor
--
-- Cada producto tiene 1 o 2 proveedores. El ON CONFLICT evita duplicar si el
-- seed se ejecuta dos veces.
-- -----------------------------------------------------------------------------
insert into public.producto_proveedor (id_producto, id_proveedor, precio_compra)
select p.id_producto, pr.id_proveedor, v.precio_compra
from (values
  ('Cabernet Sauvignon Reserva', 'Distribuidora Santa Rita SAC', 28.00),
  ('Cabernet Sauvignon Reserva', 'Bodega Viñas del Norte',       30.00),
  ('Johnnie Walker Black',       'Importaciones Andinas',       130.00),
  ('Johnnie Walker Black',       'Licores del Sur EIRL',        135.00),
  ('Flor de Caña 7 años',        'Importaciones Andinas',        62.00),
  ('Absolut Vodka Original',     'Licores del Sur EIRL',         45.00),
  ('Absolut Vodka Original',     'Importaciones Andinas',        47.00),
  ('Pisco Queirolo Acholado',    'Distribuidora Santa Rita SAC', 36.00),
  ('Malbec Clásico',             'Bodega Viñas del Norte',       24.00),
  ('Pilsen Callao Six Pack',     'Distribuidora Santa Rita SAC', 18.50),
  ('Chivas Regal 12',            'Importaciones Andinas',       115.00),
  ('Cartavio Black',             'Licores del Sur EIRL',         25.00),
  ('Pisco Portón Mosto Verde',   'Distribuidora Santa Rita SAC', 90.00),
  ('Smirnoff Red',               'Importaciones Andinas',        28.00),
  ('Tabernero Borgoña',          'Bodega Viñas del Norte',       14.00),
  ('Beefeater London Dry',       'Importaciones Andinas',        70.00)
) as v(nombre_producto, nombre_proveedor, precio_compra)
join public.producto  p  on p.nombre   = v.nombre_producto
join public.proveedor pr on pr.nombre  = v.nombre_proveedor
on conflict (id_producto, id_proveedor) do nothing;

-- -----------------------------------------------------------------------------
-- 5) Usuarios de desarrollo (uno por cada rol del sistema)
--
-- Credenciales locales:
--   * admin@unfindetranqui.pe        / admin123       → administrador (dev/QA)
--   * admingeneral@unfindetranqui.pe / admin123       → administrador_general
--   * vendedor@unfindetranqui.pe     / vendedor123    → vendedor
--   * almacenero@unfindetranqui.pe   / almacenero123  → almacenero
--
-- El bloque es idempotente: omite correos que ya existan en auth.users.
-- -----------------------------------------------------------------------------
do $$
declare
  v_cuenta   record;
  v_user_id  uuid;
begin
  for v_cuenta in
    select *
    from (values
      ('admin@unfindetranqui.pe',        'admin123',      'Administrador',         'administrador'),
      ('admingeneral@unfindetranqui.pe', 'admin123',      'Administrador General', 'administrador_general'),
      ('vendedor@unfindetranqui.pe',     'vendedor123',   'Vendedor Caja',         'vendedor'),
      ('almacenero@unfindetranqui.pe',   'almacenero123', 'Almacenero Principal',  'almacenero')
    ) as t(email, password, nombre, rol)
  loop
    if exists (select 1 from auth.users where lower(email) = lower(v_cuenta.email)) then
      raise notice 'El usuario % ya existe en auth.users, se omite.', v_cuenta.email;
      continue;
    end if;

    v_user_id := gen_random_uuid();

    -- 5a) Cuenta en auth.users
    insert into auth.users (
      id,
      instance_id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    ) values (
      v_user_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      v_cuenta.email,
      crypt(v_cuenta.password, gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      now(),
      now(),
      '', '', '', ''
    );

    -- 5b) Identidad asociada (necesaria para login email/password en GoTrue)
    insert into auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    ) values (
      gen_random_uuid(),
      v_user_id,
      jsonb_build_object('sub', v_user_id::text, 'email', v_cuenta.email),
      'email',
      v_cuenta.email,
      now(),
      now(),
      now()
    );

    -- 5c) Perfil en public.usuario
    insert into public.usuario (id_usuario, nombre, email, rol, estado)
    values (
      v_user_id,
      v_cuenta.nombre,
      v_cuenta.email,
      v_cuenta.rol::public.rol_usuario,
      'activo'::public.estado_general
    );

    raise notice 'Usuario de desarrollo creado: % (rol: %)', v_cuenta.email, v_cuenta.rol;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Candidatos de limpieza UT-357 — solo desarrollo local
--
-- Estas filas permiten probar el plazo de dos meses después de `supabase db
-- reset`. No se ejecutan en proyectos hosted salvo que alguien incluya
-- explícitamente este seed. Las fechas de baja son intencionalmente antiguas.
-- -----------------------------------------------------------------------------
insert into public.proveedor (nombre, ruc, direccion, contacto, telefono, email, estado)
select v.nombre, v.ruc, v.direccion, null, null, v.email, 'inactivo'::public.estado_general
from (values
  ('UT357 Demo Norte', '20970000001', 'Dirección de prueba 1', 'ut357-norte@example.com'),
  ('UT357 Demo Sur', '20970000002', 'Dirección de prueba 2', 'ut357-sur@example.com'),
  ('UT357 Demo Central', '20970000003', 'Dirección de prueba 3', 'ut357-central@example.com'),
  ('UT357 Demo Andinos', '20970000004', 'Dirección de prueba 4', 'ut357-andinos@example.com'),
  ('UT357 Demo Pacífico', '20970000005', 'Dirección de prueba 5', 'ut357-pacifico@example.com')
) as v(nombre, ruc, direccion, email)
where not exists (select 1 from public.proveedor p where p.nombre = v.nombre);

insert into public.producto
  (id_categoria, nombre, marca, capacidad, anada, stock_actual, stock_minimo, precio_venta, estado)
select
  coalesce(
    (select id_categoria from public.categoria where nombre = 'Vino' limit 1),
    (select id_categoria from public.categoria order by id_categoria limit 1)
  ),
  v.nombre, 'UT357 Demo', v.capacidad, 2024, 0, 0, 0, 'inactivo'::public.estado_general
from (values
  ('UT357 Producto Reserva', '750 ml'),
  ('UT357 Producto Roble', '700 ml'),
  ('UT357 Producto Botánico', '750 ml'),
  ('UT357 Producto Añejo', '1 L'),
  ('UT357 Producto Mosto Verde', '700 ml'),
  ('UT357 Producto Artesanal', '355 ml')
) as v(nombre, capacidad)
where not exists (select 1 from public.producto p where p.nombre = v.nombre);


insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
select 'proveedor', p.id_proveedor,
  'baja', (select id from auth.users where email = 'admin@unfindetranqui.pe'),
  jsonb_build_object('estado_anterior', 'activo', 'estado_nuevo', 'inactivo', 'motivo', 'Candidato de prueba UT-357'),
  now() - make_interval(months => 3)
from public.proveedor p
where p.nombre like 'UT357 Demo %'
  and not exists (select 1 from public.auditoria a where a.tabla = 'proveedor' and a.id_registro = p.id_proveedor and a.accion = 'baja');

insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
select 'producto', p.id_producto,
  'baja', (select id from auth.users where email = 'admin@unfindetranqui.pe'),
  jsonb_build_object('estado_anterior', 'activo', 'estado_nuevo', 'inactivo', 'motivo', 'Candidato de prueba UT-357'),
  now() - make_interval(months => 3)
from public.producto p
where p.nombre like 'UT357 Producto %'
  and not exists (select 1 from public.auditoria a where a.tabla = 'producto' and a.id_registro = p.id_producto and a.accion = 'baja');

-- -----------------------------------------------------------------------------
-- 6) Movimientos de inventario (últimos 14 días)
--
-- El usuario responsable es siempre el admin de desarrollo. Las fechas son
-- relativas a now() para que el gráfico del dashboard siempre muestre los
-- últimos 14 días con datos.
-- -----------------------------------------------------------------------------
insert into public.movimiento_inventario
  (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones)
select
  p.id_producto,
  (select id from auth.users where email = 'admin@unfindetranqui.pe'),
  v.tipo::public.tipo_movimiento,
  v.cantidad,
  now() - make_interval(days => v.dias_atras, hours => v.horas_atras),
  v.motivo,
  null
from (values
  -- Día 14
  ('Cabernet Sauvignon Reserva', 'entrada', 24, 14, 10, 'Compra a proveedor'),
  ('Pisco Queirolo Acholado',    'entrada', 20, 14,  9, 'Compra a proveedor'),
  -- Día 13
  ('Absolut Vodka Original',     'salida',   3, 13,  8, 'Venta'),
  ('Johnnie Walker Black',       'salida',   2, 13,  6, 'Venta'),
  ('Pilsen Callao Six Pack',     'salida',   8, 13,  5, 'Venta'),
  -- Día 12
  ('Flor de Caña 7 años',        'salida',   4, 12,  7, 'Venta'),
  ('Malbec Clásico',             'entrada', 36, 12,  9, 'Compra a proveedor'),
  ('Tabernero Borgoña',          'entrada', 60, 12, 10, 'Compra a proveedor'),
  -- Día 11
  ('Pisco Portón Mosto Verde',   'salida',   5, 11,  6, 'Venta'),
  ('Smirnoff Red',               'salida',   2, 11,  8, 'Venta'),
  -- Día 10
  ('Chivas Regal 12',            'entrada',  6, 10, 10, 'Compra a proveedor'),
  ('Cartavio Black',             'salida',   3, 10,  5, 'Venta'),
  ('Absolut Vodka Original',     'salida',   6, 10,  7, 'Venta'),
  -- Día 9
  ('Pilsen Callao Six Pack',     'entrada', 48,  9,  9, 'Compra a proveedor'),
  ('Cabernet Sauvignon Reserva', 'salida',   5,  9,  6, 'Venta'),
  -- Día 8
  ('Flor de Caña 7 años',        'entrada', 12,  8, 10, 'Compra a proveedor'),
  ('Johnnie Walker Black',       'salida',   4,  8,  8, 'Venta'),
  -- Día 7
  ('Pisco Queirolo Acholado',    'salida',   7,  7,  6, 'Venta'),
  ('Malbec Clásico',             'salida',  10,  7,  5, 'Venta'),
  ('Tabernero Borgoña',          'salida',  14,  7,  7, 'Venta'),
  -- Día 6
  ('Smirnoff Red',               'entrada', 22,  6,  9, 'Compra a proveedor'),
  ('Absolut Vodka Original',     'salida',   4,  6,  6, 'Venta'),
  -- Día 5
  ('Chivas Regal 12',            'salida',   2,  5,  8, 'Venta'),
  ('Pisco Portón Mosto Verde',   'entrada',  7,  5,  9, 'Compra a proveedor'),
  -- Día 4
  ('Cartavio Black',             'entrada', 18,  4, 10, 'Compra a proveedor'),
  ('Pilsen Callao Six Pack',     'salida',  12,  4,  5, 'Venta'),
  ('Cabernet Sauvignon Reserva', 'salida',   3,  4,  7, 'Venta'),
  -- Día 3
  ('Malbec Clásico',             'salida',   8,  3,  6, 'Venta'),
  ('Johnnie Walker Black',       'salida',   2,  3,  8, 'Venta'),
  -- Día 2
  ('Absolut Vodka Original',     'entrada', 24,  2,  9, 'Compra a proveedor'),
  ('Tabernero Borgoña',          'salida',  16,  2,  5, 'Venta'),
  ('Pisco Queirolo Acholado',    'salida',   9,  2,  7, 'Venta'),
  -- Día 1
  ('Pilsen Callao Six Pack',     'salida',   6,  1,  6, 'Venta'),
  ('Smirnoff Red',               'salida',   3,  1,  8, 'Venta'),
  ('Cartavio Black',             'salida',   4,  1,  5, 'Venta'),
  -- Hoy
  ('Cabernet Sauvignon Reserva', 'salida',   2,  0,  4, 'Venta'),
  ('Flor de Caña 7 años',        'salida',   3,  0,  6, 'Venta'),
  ('Malbec Clásico',             'salida',   5,  0,  7, 'Venta'),
  ('Pisco Queirolo Acholado',    'salida',   4,  0,  9, 'Venta'),
  ('Johnnie Walker Black',       'salida',   1,  0, 10, 'Venta')
) as v(nombre_producto, tipo, cantidad, dias_atras, horas_atras, motivo)
join public.producto p on p.nombre = v.nombre_producto
where not exists (select 1 from public.movimiento_inventario);

-- -----------------------------------------------------------------------------
-- 7) Mermas
-- -----------------------------------------------------------------------------
insert into public.merma
  (id_producto, id_usuario, cantidad, motivo, fecha, costo_unitario, observaciones)
select
  p.id_producto,
  (select id from auth.users where email = 'admin@unfindetranqui.pe'),
  v.cantidad,
  v.motivo,
  now() - make_interval(days => v.dias_atras, hours => 12),
  v.costo_unitario,
  v.observaciones
from (values
  ('Cabernet Sauvignon Reserva', 2, 'Botella rota',             9, 28.00, 'Se cayó una caja al descargar el pedido.'),
  ('Pilsen Callao Six Pack',     4, 'Producto vencido',         7, 18.50, 'Lote vencido en bodega.'),
  ('Pisco Queirolo Acholado',    1, 'Derrame',                  4, 36.00, 'Derrame al servir en barra.'),
  ('Chivas Regal 12',            1, 'Producto en mal estado',   2, 115.00, 'Botella con sello roto.')
) as v(nombre_producto, cantidad, motivo, dias_atras, costo_unitario, observaciones)
join public.producto p on p.nombre = v.nombre_producto
where not exists (select 1 from public.merma);

-- -----------------------------------------------------------------------------
-- 8) Ajustes de inventario
--
-- La diferencia se calcula como stock_fisico - stock_anterior (positivo =
-- sobrante, negativo = faltante).
-- -----------------------------------------------------------------------------
insert into public.ajuste_inventario
  (id_producto, id_usuario, stock_anterior, stock_fisico, diferencia,
   motivo, fecha, observaciones)
select
  p.id_producto,
  (select id from auth.users where email = 'admin@unfindetranqui.pe'),
  v.stock_anterior,
  v.stock_fisico,
  v.stock_fisico - v.stock_anterior,
  v.motivo,
  now() - make_interval(days => v.dias_atras, hours => 15),
  v.observaciones
from (values
  ('Flor de Caña 7 años',        14, 12, 11, 'Diferencia por conteo físico', 'Conteo trimestral.'),
  ('Malbec Clásico',             40, 36,  6, 'Diferencia por conteo físico', 'Conteo trimestral.'),
  ('Tabernero Borgoña',          58, 60,  3, 'Error de registro previo',     'Se había anotado una salida que no ocurrió.')
) as v(nombre_producto, stock_anterior, stock_fisico, dias_atras, motivo, observaciones)
join public.producto p on p.nombre = v.nombre_producto
where not exists (select 1 from public.ajuste_inventario);

-- -----------------------------------------------------------------------------
-- 9) Alertas de stock
--
-- En vez de insertar las alertas a mano (y arriesgarnos a duplicarlas o a
-- desincronizarlas del stock), llamamos a la función que la propia app usa
-- para mantenerlas al día. Recorre todos los productos y crea una alerta
-- activa para cada uno que esté en o por debajo del stock mínimo.
--
-- Es idempotente: si la alerta ya existe, no la duplica (hay un índice único
-- parcial en alerta_stock para esa garantía).
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in select id_producto from public.producto loop
    perform public.sincronizar_alerta_stock(r.id_producto);
  end loop;
end $$;
