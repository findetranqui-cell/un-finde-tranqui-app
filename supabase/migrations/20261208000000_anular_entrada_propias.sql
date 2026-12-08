-- =============================================================================
-- Ajuste de roles · El almacenero solo puede anular SUS PROPIAS compras
--
-- Reemplaza el cuerpo completo de `anular_entrada` (versión vigente:
-- 20261203000001_roles_rls_y_rpcs.sql). Único cambio funcional: tras bloquear
-- la cabecera con FOR UPDATE, se rechaza la anulación de compras ajenas
-- cuando el usuario no es administrador:
--
--   if not public.es_administrador()
--      and v_entrada.id_usuario is distinct from v_usuario then
--     raise exception 'Solo puedes anular tus propias compras';
--   end if;
--
-- es_administrador() cubre 'administrador' y 'administrador_general', que
-- conservan la capacidad de anular cualquier compra (mismo patrón que
-- `anular_venta`). La reversa de stock, la auditoría y la validación del
-- motivo no cambian. El endpoint y la UI replicarán esta regla (Fases 3/4);
-- esta es la barrera definitiva.
-- =============================================================================

create or replace function public.anular_entrada(p_id_entrada integer, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_entrada public.entrada%rowtype;
  v_detalle record;
  v_stock   integer;
begin
  if v_usuario is null or not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para anular compras';
  end if;

  if p_motivo is null or length(trim(p_motivo)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos 5 caracteres';
  end if;

  select * into v_entrada
  from public.entrada
  where id_entrada = p_id_entrada
  for update;

  if not found then
    raise exception 'La entrada no existe';
  end if;

  -- NUEVO: propiedad del documento. Un almacenero solo anula lo que registró.
  if not public.es_administrador()
     and v_entrada.id_usuario is distinct from v_usuario then
    raise exception 'Solo puedes anular tus propias compras';
  end if;

  if v_entrada.estado <> 'registrada' then
    raise exception 'La entrada ya está anulada';
  end if;

  for v_detalle in
    select d.id_producto, d.cantidad
    from public.detalle_entrada d
    where d.id_entrada = p_id_entrada
    order by d.id_producto
  loop
    select stock_actual into v_stock
    from public.producto
    where id_producto = v_detalle.id_producto
    for update;

    if not found or v_stock < v_detalle.cantidad then
      raise exception 'No se puede anular: el producto % ya no tiene stock suficiente', v_detalle.id_producto;
    end if;

    insert into public.movimiento_inventario
      (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_entrada)
    values (
      v_detalle.id_producto, v_usuario, 'salida', v_detalle.cantidad, now(),
      'Anulación de compra',
      format('Anulación de entrada #%s: %s', p_id_entrada, trim(p_motivo)),
      p_id_entrada
    );

    update public.producto
    set stock_actual = stock_actual - v_detalle.cantidad, updated_at = now()
    where id_producto = v_detalle.id_producto;

    perform public.sincronizar_alerta_stock(v_detalle.id_producto);
  end loop;

  update public.entrada
  set estado = 'anulada', motivo_anulacion = trim(p_motivo), fecha_anulacion = now(), updated_at = now()
  where id_entrada = p_id_entrada;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values ('entrada', p_id_entrada, 'anular', v_usuario, jsonb_build_object('motivo', trim(p_motivo)));

  return jsonb_build_object('id_entrada', p_id_entrada, 'estado', 'anulada');
end;
$$;

comment on function public.anular_entrada(integer, text) is
'Anula una compra revirtiendo stock con movimientos inversos. El almacenero solo puede anular sus propias compras; administrador y administrador_general pueden anular cualquiera.';

revoke execute on function public.anular_entrada(integer, text) from public, anon;
grant  execute on function public.anular_entrada(integer, text) to authenticated;

notify pgrst, 'reload schema';