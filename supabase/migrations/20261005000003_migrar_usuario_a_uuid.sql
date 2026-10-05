-- Move user references from the legacy integer profile IDs to Supabase Auth UUIDs.
-- Match profiles by email and stop safely if any profile cannot be mapped.
do $$
begin
  if exists (
    select 1
    from public.usuario u
    left join auth.users au on lower(au.email) = lower(u.email)
    where au.id is null
  ) then
    raise exception 'No se puede migrar usuario.id_usuario: hay perfiles sin usuario coincidente en auth.users (por email).';
  end if;
end $$;

-- Remove policies that might depend on the integer user columns. The next
-- migration recreates the administrator policies against UUID identifiers.
do $$
declare
  p record;
begin
  for p in
    select pol.polname, pol.polrelid::regclass as table_name
    from pg_policy pol
    where pol.polrelid in (
      'public.usuario'::regclass,
      'public.movimiento_inventario'::regclass,
      'public.merma'::regclass,
      'public.ajuste_inventario'::regclass
    )
  loop
    execute format('drop policy %I on %s', p.polname, p.table_name);
  end loop;
end $$;

alter table public.usuario add column id_usuario_uuid uuid;
update public.usuario u
set id_usuario_uuid = au.id
from auth.users au
where lower(au.email) = lower(u.email);
alter table public.usuario alter column id_usuario_uuid set not null;

alter table public.movimiento_inventario add column id_usuario_uuid uuid;
update public.movimiento_inventario m
set id_usuario_uuid = u.id_usuario_uuid
from public.usuario u
where m.id_usuario = u.id_usuario;
alter table public.movimiento_inventario alter column id_usuario_uuid set not null;

alter table public.merma add column id_usuario_uuid uuid;
update public.merma m
set id_usuario_uuid = u.id_usuario_uuid
from public.usuario u
where m.id_usuario = u.id_usuario;
alter table public.merma alter column id_usuario_uuid set not null;

alter table public.ajuste_inventario add column id_usuario_uuid uuid;
update public.ajuste_inventario a
set id_usuario_uuid = u.id_usuario_uuid
from public.usuario u
where a.id_usuario = u.id_usuario;
alter table public.ajuste_inventario alter column id_usuario_uuid set not null;

-- Remove the old integer foreign keys before replacing the referenced key.
do $$
declare
  c record;
begin
  for c in
    select con.conname, con.conrelid::regclass as table_name
    from pg_constraint con
    where con.contype = 'f'
      and con.confrelid = 'public.usuario'::regclass
  loop
    execute format('alter table %s drop constraint %I', c.table_name, c.conname);
  end loop;
end $$;

alter table public.usuario drop constraint usuario_pkey;
alter table public.usuario drop column id_usuario;
alter table public.usuario rename column id_usuario_uuid to id_usuario;
alter table public.usuario add constraint usuario_pkey primary key (id_usuario);
alter table public.usuario
  add constraint usuario_auth_user_fkey
  foreign key (id_usuario) references auth.users(id) on delete cascade;

alter table public.movimiento_inventario drop column id_usuario;
alter table public.movimiento_inventario rename column id_usuario_uuid to id_usuario;
alter table public.movimiento_inventario
  add constraint movimiento_inventario_id_usuario_fkey
  foreign key (id_usuario) references public.usuario(id_usuario);

alter table public.merma drop column id_usuario;
alter table public.merma rename column id_usuario_uuid to id_usuario;
alter table public.merma
  add constraint merma_id_usuario_fkey
  foreign key (id_usuario) references public.usuario(id_usuario);

alter table public.ajuste_inventario drop column id_usuario;
alter table public.ajuste_inventario rename column id_usuario_uuid to id_usuario;
alter table public.ajuste_inventario
  add constraint ajuste_inventario_id_usuario_fkey
  foreign key (id_usuario) references public.usuario(id_usuario);
