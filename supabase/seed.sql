-- =============================================================================
-- Datos iniciales (seed) — Un Finde Tranqui
--
-- Se ejecuta automáticamente después de las migraciones con `supabase db reset`.
-- SOLO PARA DESARROLLO LOCAL. No se aplica en proyectos hosted salvo que se
-- ejecute explícitamente `supabase db push --include-seed`.
--
-- Contenido:
--   1) Categorías base.
--   2) Usuario administrador de desarrollo (email + contraseña conocidos).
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
-- 2) Usuario administrador de desarrollo
--
-- Credenciales: admin@unfindetranqui.pe / admin123
--
-- Se inserta en tres tablas:
--   * auth.users       → la cuenta (contraseña hasheada con bcrypt).
--   * auth.identities  → la identidad del proveedor 'email' que usa GoTrue.
--   * public.usuario   → el perfil del dominio, con su rol y estado.
--
-- Notas técnicas:
--   * crypt() y gen_salt('bf') vienen de la extensión pgcrypto, que Supabase
--     habilita por defecto en el esquema `extensions`.
--   * instance_id = UUID cero es el valor que usa GoTrue en el stack local.
--   * El bloque es idempotente: si el admin ya existe, no hace nada.
-- -----------------------------------------------------------------------------
do $$
declare
  v_user_id  uuid := gen_random_uuid();
  v_email    text := 'admin@unfindetranqui.pe';
  v_password text := 'admin123';
  v_nombre   text := 'Administrador';
begin
  -- Idempotencia: si ya hay un usuario con ese email, salir sin hacer nada.
  if exists (select 1 from auth.users where email = v_email) then
    raise notice 'El admin de desarrollo ya existe, se omite la creación.';
    return;
  end if;

  -- 2a) Cuenta en auth.users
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
    v_email,
    crypt(v_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    '', '', '', ''
  );

  -- 2b) Identidad asociada (necesaria para que el login email/password funcione)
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
    jsonb_build_object('sub', v_user_id::text, 'email', v_email),
    'email',
    v_email,
    now(),
    now(),
    now()
  );

  -- 2c) Perfil en public.usuario (aquí sí aplican las políticas RLS)
  insert into public.usuario (id_usuario, nombre, email, rol, estado)
  values (v_user_id, v_nombre, v_email, 'administrador', 'activo');

  raise notice 'Admin de desarrollo creado: % / %', v_email, v_password;
end $$;