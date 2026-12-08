-- =============================================================================
-- Ajuste de roles · Baja/reactivación de catálogo SOLO administradores
--
-- Reemplaza los cuerpos completos de `cambiar_estado_producto`,
-- `cambiar_estado_proveedor` y `cambiar_estado_categoria` (versión vigente:
-- 20261203000001). Único cambio funcional en las tres: el guard pasa de
-- public.puede_gestionar_almacen() a public.es_administrador().
--
-- El almacenero CONSERVA crear/editar productos y categorías (PUT/POST siguen
-- con puede_gestionar_almacen); solo pierde el flujo de estado (PATCH), que
-- incluye tanto la baja como la reactivación (decisión confirmada del plan).
--
-- Sin cambios en: motivo ≥ 5 al dar de baja, bloqueo FOR UPDATE, protección
-- de 'fuera_de_uso', auditoría y mensajes de dominio.
-- =============================================================================

-- ---------- Producto ----------
create or replace function public.cambiar_estado_producto(
  p_id_producto integer,
  p_estado      text,
  p_motivo      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario  uuid := auth.uid();
  v_producto public.producto%rowtype;
  v_motivo   text := nullif(trim(coalesce(p_motivo, '')), '');
  v_accion   text;
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'No tienes permiso para cambiar el estado de un producto';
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

  if v_producto.estado::text = 'fuera_de_uso' then
    raise exception 'El producto fue eliminado y no se puede reactivar';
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

-- ---------- Proveedor ----------
create or replace function public.cambiar_estado_proveedor(
  p_id_proveedor integer,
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
  v_proveedor public.proveedor%rowtype;
  v_motivo    text := nullif(trim(coalesce(p_motivo, '')), '');
  v_accion    text;
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'No tienes permiso para cambiar el estado de un proveedor';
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

  if v_proveedor.estado::text = 'fuera_de_uso' then
    raise exception 'El proveedor fue depurado y no se puede reactivar';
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

-- ---------- Categoría ----------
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
  if v_usuario is null or not public.es_administrador() then
    raise exception 'No tienes permiso para cambiar el estado de una categoría';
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
      'estado_nuevo',    p_estado,
      'motivo',          v_motivo
    )
  );

  return jsonb_build_object('id_categoria', p_id_categoria, 'estado', p_estado);
end;
$$;

-- ---------- Permisos (idempotentes) ----------
revoke execute on function public.cambiar_estado_producto(integer, text, text)  from public, anon;
revoke execute on function public.cambiar_estado_proveedor(integer, text, text) from public, anon;
revoke execute on function public.cambiar_estado_categoria(integer, text, text) from public, anon;
grant  execute on function public.cambiar_estado_producto(integer, text, text)  to authenticated;
grant  execute on function public.cambiar_estado_proveedor(integer, text, text) to authenticated;
grant  execute on function public.cambiar_estado_categoria(integer, text, text) to authenticated;

notify pgrst, 'reload schema';