-- Completa el sexto candidato de producto del guion cuando el nombre
-- histórico equivalente ya existe como registro fuera de uso.

do $$
declare
  v_usuario uuid;
  v_categoria integer;
  v_producto integer;
begin
  select coalesce(
    (select u.id
       from auth.users u
       join public.usuario p on p.id_usuario = u.id
      where p.rol::text in ('administrador_general', 'administrador')
        and p.estado::text = 'activo'
      order by case when p.rol::text = 'administrador_general' then 0 else 1 end,
               u.created_at
      limit 1),
    (select p.id_usuario
       from public.usuario p
      where p.rol::text in ('administrador_general', 'administrador')
        and p.estado::text = 'activo'
      order by case when p.rol::text = 'administrador_general' then 0 else 1 end,
               p.created_at
      limit 1)
  ) into v_usuario;

  select c.id_categoria
    into v_categoria
    from public.categoria c
   where c.estado::text = 'activo'
   order by c.id_categoria
   limit 1;

  insert into public.producto
    (id_categoria, nombre, marca, capacidad, anada,
     stock_actual, stock_minimo, precio_venta, estado)
  select v_categoria, 'Whisky Reserva Escocés 12 Años', 'Reserva Escocesa',
         '750 ml', 2021, 0, 3, 169.90, 'inactivo'::public.estado_general
   where v_categoria is not null
     and not exists (
       select 1 from public.producto p
        where p.nombre = 'Whisky Reserva Escocés 12 Años'
     )
  returning id_producto into v_producto;

  if v_producto is null then
    select p.id_producto
      into v_producto
      from public.producto p
     where p.nombre = 'Whisky Reserva Escocés 12 Años'
     limit 1;
  end if;

  if v_usuario is not null and v_producto is not null
     and not exists (
       select 1 from public.auditoria a
        where a.tabla = 'producto'
          and a.id_registro = v_producto
          and a.accion = 'baja'
     ) then
    insert into public.auditoria
      (tabla, id_registro, accion, id_usuario, detalle, created_at)
    values (
      'producto', v_producto, 'baja', v_usuario,
      jsonb_build_object(
        'estado_anterior', 'activo',
        'estado_nuevo', 'inactivo',
        'motivo', 'Línea comercial discontinuada'
      ),
      now() - interval '8 months'
    );
  end if;
end;
$$;

notify pgrst, 'reload schema';
