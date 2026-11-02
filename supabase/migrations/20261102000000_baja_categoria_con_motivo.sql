-- UT-297: baja/reactivación de categorías con motivo y auditoría.
-- Mismo criterio que UT-248 (productos) y UT-249 (proveedores): la baja es
-- lógica (estado = 'inactivo'), exige un motivo y queda registrada en
-- public.auditoria con el usuario que la hizo. La tabla auditoria y las
-- acciones 'baja'/'reactivar' ya existen desde 20261024000000.

create or replace function public.cambiar_estado_categoria(
  p_id_categoria integer,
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
  v_categoria public.categoria%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_accion text;
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede cambiar el estado de una categoría';
  end if;
  if p_estado not in ('activo', 'inactivo') then
    raise exception 'Estado de categoría inválido';
  end if;
  if p_estado = 'inactivo' and (v_motivo is null or length(v_motivo) < 5) then
    raise exception 'Indica un motivo de baja de al menos 5 caracteres';
  end if;

  select * into v_categoria
    from public.categoria
   where id_categoria = p_id_categoria
   for update;
  if not found then
    raise exception 'La categoría no existe';
  end if;
  if v_categoria.estado::text = p_estado then
    raise exception 'La categoría ya se encuentra en ese estado';
  end if;

  v_accion := case when p_estado = 'inactivo' then 'baja' else 'reactivar' end;
  update public.categoria
     set estado = p_estado::public.estado_general,
         updated_at = now()
   where id_categoria = p_id_categoria;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'categoria',
    p_id_categoria,
    v_accion,
    v_usuario,
    jsonb_build_object(
      'estado_anterior', v_categoria.estado::text,
      'estado_nuevo', p_estado,
      'motivo', v_motivo
    )
  );

  return jsonb_build_object('id_categoria', p_id_categoria, 'estado', p_estado);
end;
$$;

comment on function public.cambiar_estado_categoria(integer, text, text) is
  'UT-297: da de baja o reactiva una categoría y registra el motivo y usuario en auditoria.';

revoke execute on function public.cambiar_estado_categoria(integer, text, text) from public, anon;
grant execute on function public.cambiar_estado_categoria(integer, text, text) to authenticated;
notify pgrst, 'reload schema';
