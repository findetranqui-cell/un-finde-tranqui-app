-- Sprint 1: proveedores y la relación de compra de cada producto.
-- Requiere que categoria y producto ya existan en migraciones anteriores.

create table if not exists public.proveedor (
  id_proveedor integer generated always as identity primary key,
  nombre varchar(100) not null,
  contacto varchar(120),
  telefono varchar(20),
  email varchar(150),
  estado public.estado_general not null default 'activo',
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists public.producto_proveedor (
  id_producto_proveedor integer generated always as identity primary key,
  id_producto integer not null references public.producto(id_producto) on delete cascade,
  id_proveedor integer not null references public.proveedor(id_proveedor),
  precio_compra numeric(10,2) not null check (precio_compra > 0),
  fecha_actualizacion date not null default current_date,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now(),
  unique (id_producto, id_proveedor)
);
