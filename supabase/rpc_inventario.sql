-- =============================================================================
-- Funciones RPC de inventario — Un Finde Tranqui (DT-04)
--
-- Registran el movimiento / merma / ajuste Y actualizan el stock en UNA sola
-- transacción. También crean o resuelven la alerta de stock (UT-42).
--
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar todo > Run.
-- (O guardarlo como migración: supabase/migrations/<fecha>_rpc_inventario.sql)
--
-- Supuestos (según el diagrama ER del informe). Si algo difiere, ajustar aquí:
--   * El usuario de Supabase Auth se enlaza con la tabla `usuario` por email.
--   * tipo_movimiento acepta 'entrada' / 'salida'.
--   * estado_alerta acepta 'activa' / 'resuelta'.
-- =============================================================================

-- Devuelve el id_usuario del usuario logueado (o error si no está registrado)
create or replace function public.usuario_actual_id()
returns integer
language sql
stable
security invoker
set search_path = public
as $$
  select u.id_usuario from public.usuario u
  where lower(u.email) = lower(auth.jwt() ->> 'email')
  limit 1;
$$;

-- Crea o resuelve la alerta según el stock actual del producto
create or replace function public.sincronizar_alerta_stock(p_id_producto integer)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_actual integer;
  v_minimo integer;
begin
  select stock_actual, stock_minimo into v_actual, v_minimo
  from producto where id_producto = p_id_producto;

  if v_actual <= v_minimo then
    insert into alerta_stock (id_producto, estado, fecha_generacion)
    select p_id_producto, 'activa', now()
    where not exists (
      select 1 from alerta_stock where id_producto = p_id_producto and estado = 'activa'
    );
  else
    update alerta_stock
       set estado = 'resuelta', fecha_resolucion = now()
     where id_producto = p_id_producto and estado = 'activa';
  end if;
end;
$$;

-- UT-30: movimiento de entrada o salida
create or replace function public.registrar_movimiento(
  p_id_producto integer,
  p_tipo text,
  p_cantidad integer,
  p_fecha timestamptz,
  p_motivo text,
  p_observaciones text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usuario integer := usuario_actual_id();
  v_stock integer;
  v_id integer;
begin
  if v_usuario is null then
    raise exception 'Tu correo no está registrado en la tabla usuario';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a 0';
  end if;
  if p_fecha > now() + interval '1 minute' then
    raise exception 'La fecha no puede ser futura';
  end if;

  -- Bloquea la fila del producto para evitar dos salidas simultáneas
  select stock_actual into v_stock from producto where id_producto = p_id_producto for update;
  if not found then
    raise exception 'El producto % no existe', p_id_producto;
  end if;

  if p_tipo = 'salida' and p_cantidad > v_stock then
    raise exception 'Stock insuficiente: solo hay % unidades', v_stock;
  end if;

  insert into movimiento_inventario (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones)
  values (p_id_producto, v_usuario, p_tipo::tipo_movimiento, p_cantidad, p_fecha, p_motivo, p_observaciones)
  returning id_movimiento into v_id;

  update producto
     set stock_actual = stock_actual + case when p_tipo = 'entrada' then p_cantidad else -p_cantidad end,
         updated_at = now()
   where id_producto = p_id_producto;

  perform sincronizar_alerta_stock(p_id_producto);
  return v_id;
end;
$$;

-- UT-21 / UT-22: merma (descuenta stock automáticamente)
create or replace function public.registrar_merma(
  p_id_producto integer,
  p_cantidad integer,
  p_fecha timestamptz,
  p_motivo text,
  p_costo_unitario numeric,
  p_observaciones text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usuario integer := usuario_actual_id();
  v_stock integer;
  v_id integer;
begin
  if v_usuario is null then
    raise exception 'Tu correo no está registrado en la tabla usuario';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a 0';
  end if;
  if p_costo_unitario is null or p_costo_unitario <= 0 then
    raise exception 'El costo unitario debe ser mayor a 0';
  end if;

  select stock_actual into v_stock from producto where id_producto = p_id_producto for update;
  if not found then
    raise exception 'El producto % no existe', p_id_producto;
  end if;
  if p_cantidad > v_stock then
    raise exception 'La merma (%) supera el stock actual (%)', p_cantidad, v_stock;
  end if;

  insert into merma (id_producto, id_usuario, cantidad, motivo, fecha, costo_unitario, observaciones)
  values (p_id_producto, v_usuario, p_cantidad, p_motivo, p_fecha, p_costo_unitario, p_observaciones)
  returning id_merma into v_id;

  update producto
     set stock_actual = stock_actual - p_cantidad, updated_at = now()
   where id_producto = p_id_producto;

  perform sincronizar_alerta_stock(p_id_producto);
  return v_id;
end;
$$;

-- UT-25 / UT-35 / UT-29: ajuste contra stock físico
create or replace function public.registrar_ajuste(
  p_id_producto integer,
  p_stock_fisico integer,
  p_fecha timestamptz,
  p_motivo text,
  p_observaciones text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usuario integer := usuario_actual_id();
  v_stock integer;
  v_id integer;
begin
  if v_usuario is null then
    raise exception 'Tu correo no está registrado en la tabla usuario';
  end if;
  if p_stock_fisico is null or p_stock_fisico < 0 then
    raise exception 'El stock físico no puede ser negativo';
  end if;

  select stock_actual into v_stock from producto where id_producto = p_id_producto for update;
  if not found then
    raise exception 'El producto % no existe', p_id_producto;
  end if;
  if p_stock_fisico = v_stock then
    raise exception 'No hay diferencia entre el stock del sistema y el físico';
  end if;

  insert into ajuste_inventario
    (id_producto, id_usuario, stock_anterior, stock_fisico, diferencia, motivo, fecha, observaciones)
  values
    (p_id_producto, v_usuario, v_stock, p_stock_fisico, p_stock_fisico - v_stock, p_motivo, p_fecha, p_observaciones)
  returning id_ajuste into v_id;

  update producto
     set stock_actual = p_stock_fisico, updated_at = now()
   where id_producto = p_id_producto;

  perform sincronizar_alerta_stock(p_id_producto);
  return v_id;
end;
$$;

-- Solo usuarios con sesión iniciada pueden ejecutarlas
revoke execute on function public.registrar_movimiento(integer, text, integer, timestamptz, text, text) from public, anon;
revoke execute on function public.registrar_merma(integer, integer, timestamptz, text, numeric, text) from public, anon;
revoke execute on function public.registrar_ajuste(integer, integer, timestamptz, text, text) from public, anon;
grant execute on function public.registrar_movimiento(integer, text, integer, timestamptz, text, text) to authenticated;
grant execute on function public.registrar_merma(integer, integer, timestamptz, text, numeric, text) to authenticated;
grant execute on function public.registrar_ajuste(integer, integer, timestamptz, text, text) to authenticated;
