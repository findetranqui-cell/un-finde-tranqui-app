-- =============================================================================
-- Tablas que faltan en Supabase, según el diagrama entidad-relación del informe.
-- Ya existen: categoria, producto (no se tocan).
--
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar TODO > Run.
-- Es seguro correrlo más de una vez (usa "if not exists").
-- Después de esto, ejecutar rpc_inventario.sql.
-- =============================================================================

-- ---------- Tipos enum (solo se crean si no existen) ----------
do $$ begin
  create type rol_usuario as enum ('administrador', 'inventariado', 'dueno');
exception when duplicate_object then null; end $$;

do $$ begin
  create type tipo_movimiento as enum ('entrada', 'salida');
exception when duplicate_object then null; end $$;

do $$ begin
  create type estado_alerta as enum ('activa', 'resuelta');
exception when duplicate_object then null; end $$;

-- estado_general ya existe (lo usa categoria). Se crea solo por si acaso.
do $$ begin
  create type estado_general as enum ('activo', 'inactivo');
exception when duplicate_object then null; end $$;

-- ---------- usuario ----------
-- La contraseña la guarda Supabase Auth (tabla auth.users), por eso
-- password_hash queda opcional. El enlace con Auth es por el email.
create table if not exists public.usuario (
  id_usuario     integer generated always as identity primary key,
  nombre         varchar(100) not null,
  email          varchar(150) not null unique,
  password_hash  text,
  rol            rol_usuario not null default 'inventariado',
  estado         estado_general not null default 'activo',
  created_at     timestamp not null default now(),
  updated_at     timestamp not null default now()
);

-- ---------- proveedor ----------
create table if not exists public.proveedor (
  id_proveedor  integer generated always as identity primary key,
  nombre        varchar(100) not null,
  contacto      varchar(120),
  telefono      varchar(20),
  email         varchar(150),
  estado        estado_general not null default 'activo',
  created_at    timestamp not null default now(),
  updated_at    timestamp not null default now()
);

-- ---------- producto_proveedor (muchos a muchos) ----------
create table if not exists public.producto_proveedor (
  id_producto_proveedor integer generated always as identity primary key,
  id_producto           integer not null references public.producto(id_producto) on delete cascade,
  id_proveedor          integer not null references public.proveedor(id_proveedor),
  precio_compra         decimal(10,2) not null check (precio_compra > 0),
  fecha_actualizacion   date not null default current_date,
  created_at            timestamp not null default now(),
  updated_at            timestamp not null default now(),
  unique (id_producto, id_proveedor)
);

-- ---------- movimiento_inventario ----------
create table if not exists public.movimiento_inventario (
  id_movimiento  integer generated always as identity primary key,
  id_producto    integer not null references public.producto(id_producto),
  id_usuario     integer not null references public.usuario(id_usuario),
  tipo           tipo_movimiento not null,
  cantidad       integer not null check (cantidad > 0),
  fecha          timestamp not null default now(),
  motivo         varchar(150) not null,
  observaciones  text,
  created_at     timestamp not null default now()
);
create index if not exists movimiento_fecha_idx on public.movimiento_inventario (fecha desc);

-- ---------- merma ----------
create table if not exists public.merma (
  id_merma        integer generated always as identity primary key,
  id_producto     integer not null references public.producto(id_producto),
  id_usuario      integer not null references public.usuario(id_usuario),
  cantidad        integer not null check (cantidad > 0),
  motivo          varchar(150) not null,
  fecha           timestamp not null default now(),
  costo_unitario  decimal(10,2) not null check (costo_unitario > 0),
  observaciones   text,
  created_at      timestamp not null default now()
);

-- ---------- ajuste_inventario ----------
create table if not exists public.ajuste_inventario (
  id_ajuste       integer generated always as identity primary key,
  id_producto     integer not null references public.producto(id_producto),
  id_usuario      integer not null references public.usuario(id_usuario),
  stock_anterior  integer not null,
  stock_fisico    integer not null check (stock_fisico >= 0),
  diferencia      integer not null,
  motivo          varchar(150) not null,
  fecha           timestamp not null default now(),
  observaciones   text,
  created_at      timestamp not null default now()
);

-- ---------- alerta_stock ----------
create table if not exists public.alerta_stock (
  id_alerta         integer generated always as identity primary key,
  id_producto       integer not null references public.producto(id_producto),
  estado            estado_alerta not null default 'activa',
  fecha_generacion  timestamp not null default now(),
  fecha_resolucion  timestamp
);

-- ---------- Categorías iniciales (solo si la tabla está vacía) ----------
insert into public.categoria (nombre, descripcion, estado)
select v.nombre, v.descripcion, 'activo'
from (values
  ('Vino', 'Vinos tintos, blancos y rosados'),
  ('Whisky', null),
  ('Ron', null),
  ('Vodka', null),
  ('Pisco', 'Pisco peruano'),
  ('Cerveza', null)
) as v(nombre, descripcion)
where not exists (select 1 from public.categoria);
