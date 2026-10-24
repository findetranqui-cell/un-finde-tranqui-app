-- UT-248: baja/reactivación de productos con motivo y auditoría.

-- La tabla auditoria ya existe desde la migración de compras. Se amplía el
-- catálogo de acciones para conservar también los cambios de estado.
alter table public.auditoria drop constraint if exists auditoria_accion_check;
alter table public.auditoria
  add constraint auditoria_accion_check
  check (accion in ('crear', 'editar', 'anular', 'baja', 'reactivar'));

create or replace function public.cambiar_estado_producto(
  p_id_producto integer,
  p_estado text,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_producto public.producto%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_accion text;
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede cambiar el estado de un producto';
  end if;

  if p_estado not in ('activo', 'inactivo') then
    raise exception 'Estado de producto inválido';
  end if;

  if p_estado = 'inactivo' and (v_motivo is null or length(v_motivo) < 5) then
    raise exception 'Indica un motivo de baja de al menos 5 caracteres';
  end if;

  select * into v_producto
    from public.producto
   where id_producto = p_id_producto
   for update;
  if not found then
    raise exception 'El producto no existe';
  end if;

  if v_producto.estado::text = p_estado then
    raise exception 'El producto ya se encuentra en ese estado';
  end if;

  v_accion := case when p_estado = 'inactivo' then 'baja' else 'reactivar' end;

  update public.producto
     set estado = p_estado::public.estado_general,
         updated_at = now()
   where id_producto = p_id_producto;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'producto',
    p_id_producto,
    v_accion,
    v_usuario,
    jsonb_build_object(
      'estado_anterior', v_producto.estado::text,
      'estado_nuevo', p_estado,
      'motivo', v_motivo
    )
  );

  return jsonb_build_object('id_producto', p_id_producto, 'estado', p_estado);
end;
$$;

comment on function public.cambiar_estado_producto(integer, text, text) is
  'Da de baja o reactiva un producto y registra el motivo y usuario en auditoria.';

revoke execute on function public.cambiar_estado_producto(integer, text, text) from public, anon;
grant execute on function public.cambiar_estado_producto(integer, text, text) to authenticated;

-- Fuerza a PostgREST a reconocer la función inmediatamente después de aplicar
-- la migración, evitando errores de caché del esquema en el cliente.
notify pgrst, 'reload schema';
