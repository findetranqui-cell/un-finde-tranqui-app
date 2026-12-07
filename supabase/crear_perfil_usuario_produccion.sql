-- Crear o actualizar el perfil de un usuario en un proyecto hosted.
--
-- Este script NO crea la contraseña ni manipula auth.users. Primero crea la
-- cuenta desde Supabase Studio > Authentication > Users, marca Auto Confirm
-- User y después reemplaza los valores de configuración de abajo.
-- Ejecutar solo después de aplicar todas las migraciones de roles.

do $$
declare
  v_email       text := 'REEMPLAZAR_CORREO';
  v_nombre      text := 'REEMPLAZAR_NOMBRE';
  -- Valores permitidos: 'administrador_general', 'vendedor', 'almacenero', 'administrador'
  v_rol         text := 'REEMPLAZAR_ROL';
  v_auth_id     uuid;
  v_auth_email  text;
  v_perfil_id   uuid;
begin
  if v_email like 'REEMPLAZAR_%'
     or v_nombre like 'REEMPLAZAR_%'
     or v_rol like 'REEMPLAZAR_%' then
    raise exception 'Reemplaza v_email, v_nombre y v_rol antes de ejecutar este script.';
  end if;

  if v_rol not in ('administrador_general', 'vendedor', 'almacenero', 'administrador') then
    raise exception 'Rol inválido: %. Usa administrador_general, vendedor, almacenero o administrador.', v_rol;
  end if;

  select id, email
    into v_auth_id, v_auth_email
    from auth.users
   where lower(email) = lower(v_email)
   limit 1;

  if v_auth_id is null then
    raise exception 'No existe una cuenta en auth.users para el correo %.', v_email;
  end if;

  select id_usuario
    into v_perfil_id
    from public.usuario
   where lower(email) = lower(v_email)
   limit 1;

  if v_perfil_id is not null and v_perfil_id <> v_auth_id then
    raise exception 'El correo % ya tiene un perfil asociado a otro auth.uid.', v_email;
  end if;

  insert into public.usuario (id_usuario, nombre, email, rol, estado)
  values (
    v_auth_id,
    trim(v_nombre),
    v_auth_email,
    v_rol::public.rol_usuario,
    'activo'::public.estado_general
  )
  on conflict (id_usuario) do update
        set nombre = excluded.nombre,
            email = excluded.email,
            rol = excluded.rol,
            estado = excluded.estado,
            updated_at = now();
end $$;