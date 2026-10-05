-- UT-52 and UT-53: initial tables for product registration and categories.

create table public.categoria (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.producto (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  marca text not null,
  capacidad text,
  anada text,
  categoria_id uuid references public.categoria(id),
  created_at timestamptz not null default timezone('utc', now())
);

create index producto_categoria_id_idx on public.producto (categoria_id);
