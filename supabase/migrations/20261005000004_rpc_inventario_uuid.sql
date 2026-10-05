-- =============================================================================
-- Funciones RPC de inventario (DT-04)
--
-- Registran el movimiento / merma / ajuste Y actualizan el stock en UNA sola
-- transacción, usando SELECT ... FOR UPDATE para bloquear la fila del producto
-- y evitar condiciones de carrera.
--
-- También crean o resuelven la alerta de stock (UT-42).
--
-- Diseño de seguridad:
--   * Todas las funciones son SECURITY INVOKER: respetan RLS del usuario.
--   * usuario_actual_id() devuelve auth.uid() (uuid). No hace lookup por email.
--   * Las RPC están revocadas para anon y otorgadas a authenticated.
-- =============================================================================

-- ---------- Helpers ----------

-- The legacy helper returned integer. PostgreSQL requires dropping it before
-- changing its return type to UUID; the dependent RPC bodies are replaced below.
drop function if exists public.usuario_actual_id();

-- UUID del usuario logueado.
create or replace function public.usuario_actual_id()
returns uuid
language sql
stable
security invoker
set search_path = public
as $$
  select auth.uid();
$$;

comment on function public.usuario_actual_id() is
  'UUID del usuario logueado (auth.uid()).';

-- ¿El usuario logueado tiene perfil activo en public.usuario?
create or replace function public.usuario_registrado()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1 from public.usuario
    where id_usuario = auth.uid()
      and estado = 'activo'
  );
$$;

comment on function public.usuario_registrado() is
  'Devuelve true si auth.uid() tiene un perfil activo en public.usuario.';

-- Crea o resuelve la alerta de stock según el estado actual del producto.
-- Si el producto está en o por debajo del mínimo, garantiza que exista una
-- alerta activa (el índice único parcial impide duplicados). Si está por
-- encima, resuelve las activas que hubiera.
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
  from public.producto
  where id_producto = p_id_producto;

  if v_actual <= v_minimo then
    insert into public.alerta_stock (id_producto, estado, fecha_generacion)
    select p_id_producto, 'activa', now()
    where not exists (
      select 1 from public.alerta_stock
      where id_producto = p_id_producto and estado = 'activa'
    );
  else
    update public.alerta_stock
       set estado = 'resuelta', fecha_resolucion = now()
     where id_producto = p_id_producto
       and estado = 'activa';
  end if;
end;
$$;

comment on function public.sincronizar_alerta_stock(integer) is
  'Mantiene la alerta de stock en sincronía con el estado del producto.';

-- ---------- RPC: registrar movimiento (UT-30) ----------

create or replace function public.registrar_movimiento(
  p_id_producto    integer,
  p_tipo           text,
  p_cantidad       integer,
  p_fecha          timestamptz,
  p_motivo         text,
  p_observaciones  text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usuario uuid := public.usuario_actual_id();
  v_stock   integer;
  v_id      integer;
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa';
  end if;
  if not public.usuario_registrado() then
    raise exception 'Tu usuario no está registrado en la tabla usuario';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a 0';
  end if;
  if p_fecha > now() + interval '1 minute' then
    raise exception 'La fecha no puede ser futura';
  end if;

  -- Bloquea la fila del producto para serializar operaciones concurrentes
  select stock_actual into v_stock
  from public.producto
  where id_producto = p_id_producto
  for update;

  if not found then
    raise exception 'El producto % no existe', p_id_producto;
  end if;

  if p_tipo = 'salida' and p_cantidad > v_stock then
    raise exception 'Stock insuficiente: solo hay % unidades', v_stock;
  end if;

  insert into public.movimiento_inventario
    (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones)
  values
    (p_id_producto, v_usuario, p_tipo::public.tipo_movimiento,
     p_cantidad, p_fecha, p_motivo, p_observaciones)
  returning id_movimiento into v_id;

  update public.producto
     set stock_actual = stock_actual
                      + case when p_tipo = 'entrada' then p_cantidad else -p_cantidad end
   where id_producto = p_id_producto;

  perform public.sincronizar_alerta_stock(p_id_producto);
  return v_id;
end;
$$;

-- ---------- RPC: registrar merma (UT-21, UT-22) ----------

create or replace function public.registrar_merma(
  p_id_producto    integer,
  p_cantidad       integer,
  p_fecha          timestamptz,
  p_motivo         text,
  p_costo_unitario numeric,
  p_observaciones  text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usuario uuid := public.usuario_actual_id();
  v_stock   integer;
  v_id      integer;
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa';
  end if;
  if not public.usuario_registrado() then
    raise exception 'Tu usuario no está registrado en la tabla usuario';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a 0';
  end if;
  if p_costo_unitario is null or p_costo_unitario <= 0 then
    raise exception 'El costo unitario debe ser mayor a 0';
  end if;

  select stock_actual into v_stock
  from public.producto
  where id_producto = p_id_producto
  for update;

  if not found then
    raise exception 'El producto % no existe', p_id_producto;
  end if;
  if p_cantidad > v_stock then
    raise exception 'La merma (%) supera el stock actual (%)', p_cantidad, v_stock;
  end if;

  insert into public.merma
    (id_producto, id_usuario, cantidad, motivo, fecha, costo_unitario, observaciones)
  values
    (p_id_producto, v_usuario, p_cantidad, p_motivo, p_fecha, p_costo_unitario, p_observaciones)
  returning id_merma into v_id;

  update public.producto
     set stock_actual = stock_actual - p_cantidad
   where id_producto = p_id_producto;

  perform public.sincronizar_alerta_stock(p_id_producto);
  return v_id;
end;
$$;

-- ---------- RPC: registrar ajuste (UT-25, UT-35, UT-29) ----------

create or replace function public.registrar_ajuste(
  p_id_producto    integer,
  p_stock_fisico   integer,
  p_fecha          timestamptz,
  p_motivo         text,
  p_observaciones  text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_usuario uuid := public.usuario_actual_id();
  v_stock   integer;
  v_id      integer;
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa';
  end if;
  if not public.usuario_registrado() then
    raise exception 'Tu usuario no está registrado en la tabla usuario';
  end if;
  if p_stock_fisico is null or p_stock_fisico < 0 then
    raise exception 'El stock físico no puede ser negativo';
  end if;

  select stock_actual into v_stock
  from public.producto
  where id_producto = p_id_producto
  for update;

  if not found then
    raise exception 'El producto % no existe', p_id_producto;
  end if;
  if p_stock_fisico = v_stock then
    raise exception 'No hay diferencia entre el stock del sistema y el físico';
  end if;

  insert into public.ajuste_inventario
    (id_producto, id_usuario, stock_anterior, stock_fisico,
     diferencia, motivo, fecha, observaciones)
  values
    (p_id_producto, v_usuario, v_stock, p_stock_fisico,
     p_stock_fisico - v_stock, p_motivo, p_fecha, p_observaciones)
  returning id_ajuste into v_id;

  update public.producto
     set stock_actual = p_stock_fisico
   where id_producto = p_id_producto;

  perform public.sincronizar_alerta_stock(p_id_producto);
  return v_id;
end;
$$;

-- ---------- Permisos ----------

-- Nadie sin sesión puede ejecutarlas
revoke execute on function public.registrar_movimiento(integer, text, integer, timestamptz, text, text) from public, anon;
revoke execute on function public.registrar_merma(integer, integer, timestamptz, text, numeric, text)     from public, anon;
revoke execute on function public.registrar_ajuste(integer, integer, timestamptz, text, text)             from public, anon;

-- Solo usuarios autenticados
grant execute on function public.registrar_movimiento(integer, text, integer, timestamptz, text, text) to authenticated;
grant execute on function public.registrar_merma(integer, integer, timestamptz, text, numeric, text)     to authenticated;
grant execute on function public.registrar_ajuste(integer, integer, timestamptz, text, text)             to authenticated;
