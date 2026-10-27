-- UT-248: baja/reactivación de proveedores con motivo y auditoría.

alter table public.auditoria drop constraint if exists auditoria_accion_check;
alter table public.auditoria
  add constraint auditoria_accion_check
  check (accion in ('crear', 'editar', 'anular', 'baja', 'reactivar'));

create or replace function public.cambiar_estado_proveedor(
  p_id_proveedor integer,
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
  v_proveedor public.proveedor%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_accion text;
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede cambiar el estado de un proveedor';
  end if;
  if p_estado not in ('activo', 'inactivo') then
    raise exception 'Estado de proveedor inválido';
  end if;
  if p_estado = 'inactivo' and (v_motivo is null or length(v_motivo) < 5) then
    raise exception 'Indica un motivo de baja de al menos 5 caracteres';
  end if;

  select * into v_proveedor
    from public.proveedor
   where id_proveedor = p_id_proveedor
   for update;
  if not found then
    raise exception 'El proveedor no existe';
  end if;
  if v_proveedor.estado::text = p_estado then
    raise exception 'El proveedor ya se encuentra en ese estado';
  end if;

  v_accion := case when p_estado = 'inactivo' then 'baja' else 'reactivar' end;
  update public.proveedor
     set estado = p_estado::public.estado_general,
         updated_at = now()
   where id_proveedor = p_id_proveedor;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'proveedor',
    p_id_proveedor,
    v_accion,
    v_usuario,
    jsonb_build_object(
      'estado_anterior', v_proveedor.estado::text,
      'estado_nuevo', p_estado,
      'motivo', v_motivo
    )
  );

  return jsonb_build_object('id_proveedor', p_id_proveedor, 'estado', p_estado);
end;
$$;

comment on function public.cambiar_estado_proveedor(integer, text, text) is
  'Da de baja o reactiva un proveedor y registra el motivo y usuario en auditoria.';

revoke execute on function public.cambiar_estado_proveedor(integer, text, text) from public, anon;
grant execute on function public.cambiar_estado_proveedor(integer, text, text) to authenticated;
notify pgrst, 'reload schema';
