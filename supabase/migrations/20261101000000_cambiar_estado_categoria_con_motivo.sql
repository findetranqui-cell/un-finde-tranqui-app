-- =============================================================================
-- UT-250 · Baja/reactivación de categorías con motivo y auditoría.
--
-- La tabla `categoria` no tiene columna `motivo_baja` y no la va a tener:
-- el motivo se guarda en `auditoria.detalle.motivo` junto con el estado
-- anterior y el nuevo. Es el mismo patrón que usan
-- `cambiar_estado_producto` (migración 20261024000000) y
-- `cambiar_estado_proveedor` (migración 20261024010000).
--
-- La constraint `auditoria_accion_check` ya admite 'baja' y 'reactivar'
-- desde 20261024010000, así que no hay que volver a alterarla.
--
-- Por qué una RPC y no un UPDATE directo en TS:
--   * La validación del motivo (≥5 caracteres al dar de baja) y el
--     registro en auditoría deben ocurrir en la misma transacción.
--   * `SELECT … FOR UPDATE` serializa dos bajas concurrentes sobre la
--     misma categoría y evita auditar dos veces el mismo cambio.
--   * Es el mismo contrato que ya consumen productos y proveedores desde
--     sus endpoints PATCH. Uniformidad.
--
-- Verificación manual después de aplicar:
--   select * from public.auditoria
--    where tabla = 'categoria' and accion = 'baja'
--    order by created_at desc limit 5;
--   select id_categoria, nombre, estado, updated_at
--     from public.categoria order by updated_at desc limit 5;
-- =============================================================================

create or replace function public.cambiar_estado_categoria(
  p_id_categoria integer,
  p_estado       text,
  p_motivo       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario   uuid := auth.uid();
  v_categoria public.categoria%rowtype;
  v_motivo    text := nullif(trim(coalesce(p_motivo, '')), '');
  v_accion    text;
begin
  -- ---------- 1) Autorización ----------
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede cambiar el estado de una categoría';
  end if;

  -- ---------- 2) Validación de entrada ----------
  if p_estado not in ('activo', 'inactivo') then
    raise exception 'Estado de categoría inválido';
  end if;

  if p_estado = 'inactivo' and (v_motivo is null or length(v_motivo) < 5) then
    raise exception 'Indica un motivo de baja de al menos 5 caracteres';
  end if;

  -- ---------- 3) Bloqueo de la fila ----------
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

  -- ---------- 4) Update + auditoría en la misma transacción ----------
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
      'estado_nuevo',    p_estado,
      'motivo',          v_motivo
    )
  );

  return jsonb_build_object('id_categoria', p_id_categoria, 'estado', p_estado);
end;
$$;

comment on function public.cambiar_estado_categoria(integer, text, text) is
  'Da de baja o reactiva una categoría y registra el motivo y usuario en auditoria.';

-- ---------- Permisos ----------
revoke execute on function public.cambiar_estado_categoria(integer, text, text) from public, anon;
grant  execute on function public.cambiar_estado_categoria(integer, text, text) to authenticated;

-- Fuerza a PostgREST a reconocer la función inmediatamente después de aplicar
-- la migración, evitando errores de caché del esquema en el cliente.
notify pgrst, 'reload schema';
