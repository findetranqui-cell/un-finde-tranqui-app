-- =============================================================================
--
-- Reglas implementadas:
--   * es_administrador()      → 'administrador' o 'administrador_general' activos
--   * puede_vender()          → admin / admin_general / vendedor activos
--   * puede_gestionar_almacen() → admin / admin_general / almacenero activos
--   * puede_ver_catalogo()    → cualquier usuario activo en public.usuario
--   * public.usuario          → cada usuario activo puede leer su propio perfil
--   * anular_venta()          → un vendedor solo puede anular sus propias ventas
-- =============================================================================

-- ---------- 1) Helpers de autorización ----------
-- Todos SECURITY DEFINER para evitar recursión en RLS al consultar public.usuario.

create or replace function public.es_administrador()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.usuario
    where id_usuario = auth.uid()
      and rol::text in ('administrador', 'administrador_general')
      and estado = 'activo'
  );
$$;

comment on function public.es_administrador() is
  'True si el usuario logueado es administrador o administrador_general activo.';

create or replace function public.usuario_registrado()
returns boolean
language sql
stable
security definer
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

create or replace function public.puede_ver_catalogo()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.usuario_registrado();
$$;

comment on function public.puede_ver_catalogo() is
  'True si el usuario activo puede consultar catálogo de productos y categorías.';

create or replace function public.puede_vender()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.usuario
    where id_usuario = auth.uid()
      and rol::text in ('administrador', 'administrador_general', 'vendedor')
      and estado = 'activo'
  );
$$;

comment on function public.puede_vender() is
  'True si el usuario activo puede operar en ventas.';

create or replace function public.puede_gestionar_almacen()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.usuario
    where id_usuario = auth.uid()
      and rol::text in ('administrador', 'administrador_general', 'almacenero')
      and estado = 'activo'
  );
$$;

comment on function public.puede_gestionar_almacen() is
  'True si el usuario activo puede operar en compras, catálogo e inventario.';

revoke execute on function public.es_administrador() from public, anon;
revoke execute on function public.usuario_registrado() from public, anon;
revoke execute on function public.puede_ver_catalogo() from public, anon;
revoke execute on function public.puede_vender() from public, anon;
revoke execute on function public.puede_gestionar_almacen() from public, anon;

grant execute on function public.es_administrador() to authenticated;
grant execute on function public.usuario_registrado() to authenticated;
grant execute on function public.puede_ver_catalogo() to authenticated;
grant execute on function public.puede_vender() to authenticated;
grant execute on function public.puede_gestionar_almacen() to authenticated;

-- ---------- 2) Políticas RLS por tabla ----------

-- usuario: admin gestiona todo; cualquier usuario activo lee su propia fila
drop policy if exists "solo_administradores" on public.usuario;
drop policy if exists "usuario_admin_todo" on public.usuario;
drop policy if exists "usuario_ver_propio_perfil" on public.usuario;

create policy "usuario_admin_todo" on public.usuario
  for all to authenticated
  using (public.es_administrador())
  with check (public.es_administrador());

create policy "usuario_ver_propio_perfil" on public.usuario
  for select to authenticated
  using (id_usuario = auth.uid() and estado = 'activo');

-- categoria, producto, alerta_stock: lectura para todos los roles activos; escritura solo almacén/admin
do $$
declare
  t text;
begin
  foreach t in array array['categoria', 'producto', 'alerta_stock'] loop
    execute format('drop policy if exists "solo_administradores" on public.%I', t);
    execute format('drop policy if exists "%s_leer_activos" on public.%I', t, t);
    execute format('drop policy if exists "%s_insertar_almacen" on public.%I', t, t);
    execute format('drop policy if exists "%s_actualizar_almacen" on public.%I', t, t);
    execute format('drop policy if exists "%s_eliminar_almacen" on public.%I', t, t);

    execute format(
      'create policy "%s_leer_activos" on public.%I for select to authenticated using (public.puede_ver_catalogo())',
      t, t
    );
    execute format(
      'create policy "%s_insertar_almacen" on public.%I for insert to authenticated with check (public.puede_gestionar_almacen())',
      t, t
    );
    execute format(
      'create policy "%s_actualizar_almacen" on public.%I for update to authenticated using (public.puede_gestionar_almacen()) with check (public.puede_gestionar_almacen())',
      t, t
    );
    execute format(
      'create policy "%s_eliminar_almacen" on public.%I for delete to authenticated using (public.puede_gestionar_almacen())',
      t, t
    );
  end loop;
end $$;

-- proveedor, producto_proveedor, movimiento_inventario, merma, ajuste_inventario: solo almacén/admin
-- (oculta precio_compra y trazabilidad interna a vendedor)
do $$
declare
  t text;
begin
  foreach t in array array[
    'proveedor',
    'producto_proveedor',
    'movimiento_inventario',
    'merma',
    'ajuste_inventario'
  ] loop
    execute format('drop policy if exists "solo_administradores" on public.%I', t);
    execute format('drop policy if exists "%s_almacen_todo" on public.%I', t, t);
    execute format(
      'create policy "%s_almacen_todo" on public.%I
         for all to authenticated
         using (public.puede_gestionar_almacen())
         with check (public.puede_gestionar_almacen())',
      t, t
    );
  end loop;
end $$;

-- entrada y detalle_entrada: lectura solo almacén/admin
drop policy if exists entradas_solo_administradores on public.entrada;
drop policy if exists entradas_almacen_select on public.entrada;
create policy entradas_almacen_select on public.entrada
  for select to authenticated using (public.puede_gestionar_almacen());

drop policy if exists detalles_entrada_solo_administradores on public.detalle_entrada;
drop policy if exists detalles_entrada_almacen_select on public.detalle_entrada;
create policy detalles_entrada_almacen_select on public.detalle_entrada
  for select to authenticated using (public.puede_gestionar_almacen());

-- documento_ajuste y merma_documento: lectura solo almacén/admin
drop policy if exists documento_ajuste_solo_administradores on public.documento_ajuste;
drop policy if exists documento_ajuste_almacen_select on public.documento_ajuste;
create policy documento_ajuste_almacen_select on public.documento_ajuste
  for select to authenticated using (public.puede_gestionar_almacen());

drop policy if exists merma_documento_solo_administradores on public.merma_documento;
drop policy if exists merma_documento_almacen_select on public.merma_documento;
create policy merma_documento_almacen_select on public.merma_documento
  for select to authenticated using (public.puede_gestionar_almacen());

-- venta y detalle_venta: lectura para vendedor/admin
drop policy if exists ventas_solo_administradores on public.venta;
drop policy if exists ventas_vendedor_select on public.venta;
create policy ventas_vendedor_select on public.venta
  for select to authenticated using (public.puede_vender());

drop policy if exists detalles_venta_solo_administradores on public.detalle_venta;
drop policy if exists detalles_venta_vendedor_select on public.detalle_venta;
create policy detalles_venta_vendedor_select on public.detalle_venta
  for select to authenticated using (public.puede_vender());

-- auditoria: admin lee todo; almacenero puede leer motivo de baja de catálogos al reactivar
drop policy if exists auditoria_solo_administradores on public.auditoria;
drop policy if exists auditoria_admin_select on public.auditoria;
drop policy if exists auditoria_almacen_bajas_select on public.auditoria;

create policy auditoria_admin_select on public.auditoria
  for select to authenticated using (public.es_administrador());

create policy auditoria_almacen_bajas_select on public.auditoria
  for select to authenticated using (
    public.puede_gestionar_almacen()
    and tabla in ('producto', 'proveedor', 'categoria')
    and accion = 'baja'
  );

-- ---------- 3) RPCs de Ventas ----------

create or replace function public.registrar_venta(
  p_serie             text default 'B001',
  p_tipo_doc_cliente  text default null,
  p_cliente_documento text default null,
  p_cliente_nombre    text default null,
  p_forma_pago        text default 'efectivo',
  p_observacion       text default null,
  p_ip                text default null,
  p_estacion          text default null,
  p_items             jsonb default '[]'::jsonb
)
returns table (id_venta integer, serie varchar, correlativo varchar, total numeric)
language plpgsql security definer
set search_path = public
as $$
declare
  v_usuario       uuid := auth.uid();
  v_id_venta      integer;
  v_serie         text := upper(trim(coalesce(p_serie, 'B001')));
  v_correlativo   text;
  v_item          jsonb;
  v_id_producto   integer;
  v_cantidad      integer;
  v_precio        numeric(12,2);
  v_descuento     numeric(5,2);
  v_isc_pct       numeric(5,2);
  v_stock         integer;
  v_base          numeric(12,2);
  v_igv_linea     numeric(12,2);
  v_isc_linea     numeric(12,2);
  v_subtotal      numeric(12,2) := 0;
  v_igv           numeric(12,2) := 0;
  v_isc           numeric(12,2) := 0;
  v_total         numeric(12,2) := 0;
  v_numero        integer;
  v_productos     integer[] := '{}'::integer[];
  v_tipo_doc      public.tipo_doc_cliente;
begin
  if v_usuario is null or not public.puede_vender() then
    raise exception 'No tienes permiso para registrar ventas';
  end if;
  if v_serie !~ '^[A-Z0-9]{1,10}$' then raise exception 'La serie no es válida'; end if;
  if p_forma_pago not in ('efectivo', 'tarjeta', 'yape_plin', 'transferencia') then
    raise exception 'La forma de pago no es válida';
  end if;
  if nullif(trim(coalesce(p_tipo_doc_cliente, '')), '') is not null then
    v_tipo_doc := nullif(trim(p_tipo_doc_cliente), '')::public.tipo_doc_cliente;
  end if;
  if v_tipo_doc = 'DNI' and nullif(trim(p_cliente_documento), '') is not null
     and p_cliente_documento !~ '^[0-9]{8}$' then
    raise exception 'El DNI debe tener 8 dígitos';
  end if;
  if v_tipo_doc = 'RUC' and nullif(trim(p_cliente_documento), '') is not null
     and p_cliente_documento !~ '^(10|15|20)[0-9]{9}$' then
    raise exception 'El RUC debe tener 11 dígitos y un prefijo válido';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'La venta debe tener al menos un producto';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'id_producto')::integer loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad := (v_item->>'cantidad')::integer;
    v_descuento := coalesce((v_item->>'descuento_pct')::numeric, 0);
    if v_id_producto is null or v_cantidad is null or v_cantidad <= 0 or v_descuento < 0 or v_descuento > 100 then
      raise exception 'Cada detalle debe tener producto, cantidad y descuento válidos';
    end if;
    if v_id_producto = any(v_productos) then raise exception 'No se puede repetir el mismo producto en una venta'; end if;
    v_productos := array_append(v_productos, v_id_producto);

    select stock_actual, precio_venta, coalesce(isc_pct, 0)
      into v_stock, v_precio, v_isc_pct
      from public.producto
     where id_producto = v_id_producto and estado = 'activo'
     for update;
    if not found then raise exception 'El producto % no existe o está inactivo', v_id_producto; end if;
    if v_stock < v_cantidad then raise exception 'Stock insuficiente (disponible: %, solicitado: %)', v_stock, v_cantidad; end if;

    v_base := round((v_precio * v_cantidad * (1 - v_descuento / 100)) / (1 + 0.18 + v_isc_pct / 100), 2);
    v_isc_linea := round(v_base * v_isc_pct / 100, 2);
    v_igv_linea := round((v_precio * v_cantidad * (1 - v_descuento / 100)) - v_base - v_isc_linea, 2);
    v_subtotal := v_subtotal + v_base;
    v_igv := v_igv + v_igv_linea;
    v_isc := v_isc + v_isc_linea;
  end loop;
  v_total := round(v_subtotal + v_igv + v_isc, 2);

  if v_total > 700 and (v_tipo_doc is null or nullif(trim(coalesce(p_cliente_documento, '')), '') is null
     or nullif(trim(coalesce(p_cliente_nombre, '')), '') is null) then
    raise exception 'Ventas que superan S/ 700 requieren DNI/RUC y nombre completo del cliente';
  end if;
  if v_tipo_doc = 'RUC' and nullif(trim(coalesce(p_cliente_nombre, '')), '') is null then
    raise exception 'Las ventas con RUC requieren la razón social del cliente';
  end if;

  v_numero := public.siguiente_correlativo_venta(current_date, v_serie);
  v_correlativo := lpad(v_numero::text, 8, '0');
  insert into public.venta (
    id_usuario, fecha_documento, serie, correlativo, tipo_doc_cliente,
    cliente_documento, cliente_nombre, forma_pago, subtotal, igv, isc, total,
    observacion, ip_registro, estacion
  ) values (
    v_usuario, current_date, v_serie, v_correlativo, v_tipo_doc,
    nullif(trim(coalesce(p_cliente_documento, '')), ''),
    nullif(trim(coalesce(p_cliente_nombre, '')), ''),
    p_forma_pago::public.forma_pago, v_subtotal, v_igv, v_isc, v_total,
    nullif(trim(coalesce(p_observacion, '')), ''), p_ip, p_estacion
  ) returning public.venta.id_venta into v_id_venta;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad := (v_item->>'cantidad')::integer;
    v_descuento := coalesce((v_item->>'descuento_pct')::numeric, 0);
    select precio_venta, coalesce(isc_pct, 0) into v_precio, v_isc_pct from public.producto where id_producto = v_id_producto;
    v_base := round((v_precio * v_cantidad * (1 - v_descuento / 100)) / (1 + 0.18 + v_isc_pct / 100), 2);
    insert into public.detalle_venta (id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal)
    values (v_id_venta, v_id_producto, v_cantidad, v_precio, v_descuento, v_base);
    insert into public.movimiento_inventario (id_producto, id_usuario, tipo, cantidad, motivo, observaciones, id_venta)
    values (v_id_producto, v_usuario, 'salida', v_cantidad, 'Venta', format('Venta %s-%s', v_serie, v_correlativo), v_id_venta);
    update public.producto set stock_actual = stock_actual - v_cantidad, updated_at = now()
     where id_producto = v_id_producto;
    perform public.sincronizar_alerta_stock(v_id_producto);
  end loop;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values ('venta', v_id_venta, 'crear', v_usuario,
          jsonb_build_object('serie', v_serie, 'correlativo', v_correlativo, 'total', v_total));
  return query select v_id_venta, v_serie::varchar, v_correlativo::varchar, v_total;
end;
$$;

create or replace function public.anular_venta(
  p_id_venta integer,
  p_motivo   text,
  p_ip       text default null,
  p_estacion text default null
)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_usuario   uuid := auth.uid();
  v_estado    public.estado_venta;
  v_owner     uuid;
  v_fecha_doc date;
  v_stats     record;
  m           record;
begin
  if v_usuario is null or not public.puede_vender() then
    raise exception 'No tienes permiso para anular ventas';
  end if;
  if p_motivo is null or length(trim(p_motivo)) < 5 then
    raise exception 'El motivo debe tener al menos 5 caracteres';
  end if;

  select estado, id_usuario, fecha_documento
    into v_estado, v_owner, v_fecha_doc
    from public.venta
   where id_venta = p_id_venta
   for update;
  if v_estado is null then raise exception 'La venta % no existe', p_id_venta; end if;

  if not public.es_administrador() and v_owner is distinct from v_usuario then
    raise exception 'Solo puedes anular tus propias ventas';
  end if;

  if v_estado = 'anulado' then raise exception 'La venta ya está anulada'; end if;

  select * into v_stats from public.estadisticas_anulaciones_mes(v_owner, v_fecha_doc);
  if not v_stats.puede_anular then
    raise exception 'Límite de anulaciones del mes alcanzado (vendedor: % de %, global: % de %). No se puede anular esta venta.',
      v_stats.anuladas_usuario, v_stats.cupo_usuario,
      v_stats.anuladas_global, v_stats.cupo_global;
  end if;

  for m in
    select mv.id_movimiento, mv.id_producto, mv.cantidad
      from public.movimiento_inventario mv
     where mv.id_venta = p_id_venta and mv.tipo = 'salida'
       and mv.id_movimiento_origen is null
       and not exists (select 1 from public.movimiento_inventario r where r.id_movimiento_origen = mv.id_movimiento)
     order by mv.id_producto
  loop
    insert into public.movimiento_inventario
      (id_producto, id_usuario, tipo, cantidad, motivo, observaciones, id_venta, id_movimiento_origen, motivo_especial)
    values (m.id_producto, v_usuario, 'entrada', m.cantidad, 'Reversa por anulación de venta', trim(p_motivo), p_id_venta, m.id_movimiento, 'reversion_anulacion');
    update public.producto set stock_actual = stock_actual + m.cantidad, updated_at = now()
     where id_producto = m.id_producto;
    perform public.sincronizar_alerta_stock(m.id_producto);
  end loop;
  update public.detalle_venta set estado = 'anulado' where id_venta = p_id_venta and estado = 'activo';
  update public.venta set estado = 'anulado', motivo_anulacion = trim(p_motivo), fecha_anulacion = now(),
    id_usuario_anulacion = v_usuario, ip_registro = coalesce(p_ip, ip_registro), estacion = coalesce(p_estacion, estacion), updated_at = now()
  where id_venta = p_id_venta;
  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values ('venta', p_id_venta, 'anular', v_usuario, jsonb_build_object('motivo', trim(p_motivo)));
  return p_id_venta;
end;
$$;

-- ---------- 4) RPCs de Compras y Sugerencias ----------

create or replace function public.registrar_entrada(
  p_id_proveedor    integer,
  p_tipo_documento  text,
  p_serie           text default null,
  p_numero          text default null,
  p_fecha_documento date default current_date,
  p_igv             numeric default 0,
  p_observacion     text default null,
  p_items           jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario       uuid := auth.uid();
  v_entrada       public.entrada%rowtype;
  v_item          jsonb;
  v_id_producto   integer;
  v_cantidad      integer;
  v_precio        numeric(12,2);
  v_subtotal_line numeric(12,2);
  v_subtotal      numeric(12,2) := 0;
  v_igv           numeric(12,2);
  v_total         numeric(12,2);
  v_stock         integer;
  v_estado        public.estado_general;
  v_serie         text;
  v_numero        text;
  v_numero_entero integer;
  v_productos     integer[] := '{}'::integer[];
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa';
  end if;
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para registrar compras';
  end if;
  if p_id_proveedor is null or not exists (
    select 1 from public.proveedor
    where id_proveedor = p_id_proveedor and estado = 'activo'
  ) then
    raise exception 'El proveedor no existe o está inactivo';
  end if;
  if p_tipo_documento is null or p_tipo_documento not in ('factura', 'boleta', 'guia', 'otro') then
    raise exception 'El tipo de documento no es válido';
  end if;
  v_serie := nullif(upper(trim(p_serie)), '');
  if v_serie is not null and v_serie !~ '^[A-Z0-9]{1,20}$' then
    raise exception 'La serie solo puede contener letras y números (máximo 20 caracteres)';
  end if;
  if v_serie is null and nullif(trim(p_numero), '') is not null then
    raise exception 'No se puede indicar un número sin serie';
  end if;
  if v_serie is not null and nullif(trim(p_numero), '') is not null then
    raise exception 'El número se genera automáticamente por fecha y serie';
  end if;
  if p_fecha_documento is null or p_fecha_documento > current_date then
    raise exception 'La fecha del documento no puede ser futura';
  end if;
  if p_igv is null or p_igv < 0 or round(p_igv, 2) <> p_igv then
    raise exception 'El IGV debe ser un importe no negativo con máximo 2 decimales';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'La compra debe tener al menos un producto';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'La compra no puede superar 100 líneas';
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_items)
    order by (value->>'id_producto')::integer
  loop
    begin
      v_id_producto := (v_item->>'id_producto')::integer;
      v_cantidad := (v_item->>'cantidad')::integer;
      v_precio := round((v_item->>'precio_compra')::numeric, 2);
    exception when others then
      raise exception 'Cada detalle debe incluir id_producto, cantidad y precio_compra válidos';
    end;

    if v_id_producto is null or v_id_producto <= 0
       or v_cantidad is null or v_cantidad <= 0
       or v_precio is null or v_precio <= 0 then
      raise exception 'Cada detalle debe tener producto, cantidad y precio de compra positivos';
    end if;
    if v_id_producto = any(v_productos) then
      raise exception 'No se puede repetir el mismo producto en una compra';
    end if;
    v_productos := array_append(v_productos, v_id_producto);

    select stock_actual, estado
      into v_stock, v_estado
      from public.producto
     where id_producto = v_id_producto
     for update;
    if not found then
      raise exception 'El producto % no existe', v_id_producto;
    end if;
    if v_estado <> 'activo' then
      raise exception 'El producto % está inactivo', v_id_producto;
    end if;

    v_subtotal_line := round(v_cantidad * v_precio, 2);
    v_subtotal := round(v_subtotal + v_subtotal_line, 2);
  end loop;

  v_igv := round(coalesce(p_igv, 0), 2);
  v_total := round(v_subtotal + v_igv, 2);

  if v_serie is not null then
    insert into public.secuencia_entrada (fecha_documento, tipo_documento, serie)
    values (p_fecha_documento, p_tipo_documento::public.tipo_documento_entrada, v_serie)
    on conflict (fecha_documento, tipo_documento, serie) do nothing;

    update public.secuencia_entrada
       set ultimo_numero = ultimo_numero + 1
     where fecha_documento = p_fecha_documento
       and tipo_documento = p_tipo_documento::public.tipo_documento_entrada
       and serie = v_serie
       and ultimo_numero < 99999999
     returning ultimo_numero into v_numero_entero;

    if not found then
      raise exception 'Se agotó la numeración diaria de la serie %', v_serie;
    end if;
    v_numero := lpad(v_numero_entero::text, 8, '0');
  end if;

  insert into public.entrada (
    id_proveedor, id_usuario, tipo_documento, serie, numero,
    fecha_documento, subtotal, igv, total, observacion
  ) values (
    p_id_proveedor, v_usuario, p_tipo_documento::public.tipo_documento_entrada,
    v_serie, v_numero,
    p_fecha_documento, v_subtotal, v_igv, v_total, nullif(trim(p_observacion), '')
  ) returning * into v_entrada;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad := (v_item->>'cantidad')::integer;
    v_precio := round((v_item->>'precio_compra')::numeric, 2);
    v_subtotal_line := round(v_cantidad * v_precio, 2);

    insert into public.detalle_entrada (id_entrada, id_producto, cantidad, precio_compra, subtotal)
    values (v_entrada.id_entrada, v_id_producto, v_cantidad, v_precio, v_subtotal_line);

    insert into public.movimiento_inventario
      (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_entrada)
    values (
      v_id_producto, v_usuario, 'entrada', v_cantidad,
      (p_fecha_documento::timestamp at time zone 'UTC'),
      'Compra a proveedor',
      format('Entrada #%s%s', v_entrada.id_entrada,
        case when v_numero is not null then format(' · Documento %s-%s', v_serie, v_numero) else '' end),
      v_entrada.id_entrada
    );

    update public.producto
       set stock_actual = stock_actual + v_cantidad,
           updated_at = now()
     where id_producto = v_id_producto;

    insert into public.producto_proveedor (id_producto, id_proveedor, precio_compra, fecha_actualizacion)
    values (v_id_producto, p_id_proveedor, v_precio, p_fecha_documento)
    on conflict (id_producto, id_proveedor) do update
      set precio_compra = excluded.precio_compra,
          fecha_actualizacion = excluded.fecha_actualizacion,
          updated_at = now();

    perform public.sincronizar_alerta_stock(v_id_producto);
  end loop;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'entrada', v_entrada.id_entrada, 'crear', v_usuario,
    jsonb_build_object(
      'id_proveedor', p_id_proveedor,
      'lineas', jsonb_array_length(p_items),
      'serie', v_serie,
      'numero', v_numero,
      'total', v_total
    )
  );

  return jsonb_build_object(
    'id_entrada', v_entrada.id_entrada,
    'subtotal', v_subtotal,
    'igv', v_igv,
    'total', v_total,
    'lineas', jsonb_array_length(p_items)
  );
end;
$$;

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
  v_stock integer;
begin
  if v_usuario is null or not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para anular compras';
  end if;
  if p_motivo is null or length(trim(p_motivo)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos 5 caracteres';
  end if;

  select * into v_entrada from public.entrada where id_entrada = p_id_entrada for update;
  if not found then raise exception 'La entrada no existe'; end if;
  if v_entrada.estado <> 'registrada' then raise exception 'La entrada ya está anulada'; end if;

  for v_detalle in
    select d.id_producto, d.cantidad
      from public.detalle_entrada d
     where d.id_entrada = p_id_entrada
     order by d.id_producto
  loop
    select stock_actual into v_stock from public.producto
     where id_producto = v_detalle.id_producto for update;
    if not found or v_stock < v_detalle.cantidad then
      raise exception 'No se puede anular: el producto % ya no tiene stock suficiente', v_detalle.id_producto;
    end if;
    insert into public.movimiento_inventario
      (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_entrada)
    values (
      v_detalle.id_producto, v_usuario, 'salida', v_detalle.cantidad, now(),
      'Anulación de compra', format('Anulación de entrada #%s: %s', p_id_entrada, trim(p_motivo)),
      p_id_entrada
    );
    update public.producto set stock_actual = stock_actual - v_detalle.cantidad, updated_at = now()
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

create or replace function public.proveedores_con_sugerencias(
  p_desde date,
  p_hasta date
)
returns table (
  id_proveedor    integer,
  nombre          varchar,
  productos_count bigint
)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para consultar sugerencias de compra';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'El periodo es obligatorio';
  end if;
  if p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser mayor que la fecha hasta';
  end if;
  if p_hasta > current_date then
    raise exception 'La fecha hasta no puede ser futura';
  end if;

  return query
  with ventas_periodo as (
    select dv.id_producto, sum(dv.cantidad)::bigint as cantidad_vendida
      from public.detalle_venta dv
      join public.venta v on v.id_venta = dv.id_venta
     where dv.estado = 'activo'
       and v.estado = 'activo'
       and v.fecha_documento between p_desde and p_hasta
     group by dv.id_producto
  )
  select
    prov.id_proveedor,
    prov.nombre,
    count(distinct p.id_producto)::bigint as productos_count
  from public.proveedor prov
  join public.producto_proveedor pp on pp.id_proveedor = prov.id_proveedor
  join public.producto p on p.id_producto = pp.id_producto
  join ventas_periodo vp on vp.id_producto = p.id_producto
  where prov.estado = 'activo'
    and p.estado = 'activo'
    and p.stock_actual <= p.stock_minimo
    and vp.cantidad_vendida > 0
  group by prov.id_proveedor, prov.nombre
  order by productos_count desc, prov.nombre;
end;
$$;

create or replace function public.sugerencias_compra(
  p_desde        date,
  p_hasta        date,
  p_id_proveedor integer
)
returns table (
  id_producto       integer,
  nombre            varchar,
  capacidad         varchar,
  stock_actual      integer,
  stock_minimo      integer,
  cantidad_vendida  bigint,
  cantidad_sugerida integer,
  precio_compra     numeric
)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para consultar sugerencias de compra';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'El periodo es obligatorio';
  end if;
  if p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser mayor que la fecha hasta';
  end if;
  if p_hasta > current_date then
    raise exception 'La fecha hasta no puede ser futura';
  end if;
  if p_id_proveedor is null or not exists (
    select 1 from public.proveedor
     where id_proveedor = p_id_proveedor and estado = 'activo'
  ) then
    raise exception 'El proveedor no existe o está inactivo';
  end if;

  return query
  with ventas_periodo as (
    select dv.id_producto, sum(dv.cantidad)::bigint as cantidad_vendida
      from public.detalle_venta dv
      join public.venta v on v.id_venta = dv.id_venta
     where dv.estado = 'activo'
       and v.estado = 'activo'
       and v.fecha_documento between p_desde and p_hasta
     group by dv.id_producto
  )
  select
    p.id_producto,
    p.nombre,
    p.capacidad,
    p.stock_actual,
    p.stock_minimo,
    vp.cantidad_vendida,
    greatest(p.stock_minimo - p.stock_actual + vp.cantidad_vendida, 1)::integer as cantidad_sugerida,
    pp.precio_compra
  from public.producto p
  join public.producto_proveedor pp on pp.id_producto = p.id_producto
  join public.proveedor prov on prov.id_proveedor = pp.id_proveedor
  join ventas_periodo vp on vp.id_producto = p.id_producto
  where pp.id_proveedor = p_id_proveedor
    and prov.estado = 'activo'
    and p.estado = 'activo'
    and p.stock_actual <= p.stock_minimo
    and vp.cantidad_vendida > 0
  order by vp.cantidad_vendida desc, p.nombre;
end;
$$;

-- ---------- 5) RPCs de Catálogo (Productos, Categorías, Proveedores) ----------

create or replace function public.actualizar_producto_con_proveedores(
  p_id_producto integer,
  p_producto    jsonb,
  p_proveedores jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario          uuid := auth.uid();
  v_producto         public.producto%rowtype;
  v_actuales         integer[];
  v_nuevos           integer[];
  v_anadidos         integer[];
  v_eliminados       integer[];
  v_comunes          integer[];
  v_item             jsonb;
  v_id               integer;
  v_precio           numeric;
  v_precio_anterior  numeric;
  v_compras          integer;
  v_nombre_proveedor varchar(100);
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa';
  end if;
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para modificar productos';
  end if;

  if jsonb_typeof(p_producto) is distinct from 'object' then
    raise exception 'Los datos del producto deben ser un objeto JSON';
  end if;
  if jsonb_typeof(coalesce(p_proveedores, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'La lista de proveedores debe ser un array JSON';
  end if;

  if (p_producto->>'id_categoria') is null
     or (p_producto->>'nombre') is null
     or (p_producto->>'marca') is null
     or (p_producto->>'capacidad') is null
     or (p_producto->>'anada') is null
     or (p_producto->>'estado') is null
     or (p_producto->>'stock_minimo') is null
     or (p_producto->>'precio_venta') is null then
    raise exception 'Faltan campos obligatorios del producto';
  end if;

  select * into v_producto
    from public.producto
   where id_producto = p_id_producto
   for update;
  if not found then
    raise exception 'El producto no existe';
  end if;

  perform 1
    from public.producto_proveedor
   where id_producto = p_id_producto
   for update;

  select coalesce(array_agg(id_proveedor order by id_proveedor), '{}'::integer[])
    into v_actuales
    from public.producto_proveedor
   where id_producto = p_id_producto;

  if (select count(*) from jsonb_array_elements(coalesce(p_proveedores, '[]'::jsonb)))
     <> (select count(distinct (item->>'id_proveedor'))
           from jsonb_array_elements(coalesce(p_proveedores, '[]'::jsonb)) as item) then
    raise exception 'No se puede repetir el mismo proveedor en la lista';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_proveedores, '[]'::jsonb)) loop
    begin
      v_id     := (v_item->>'id_proveedor')::integer;
      v_precio := (v_item->>'precio_compra')::numeric;
    exception when others then
      raise exception 'Cada proveedor debe tener id_proveedor y precio_compra válidos';
    end;

    if v_id is null or v_id <= 0 then
      raise exception 'id_proveedor inválido en la lista';
    end if;
    if v_precio is null or v_precio <= 0 then
      raise exception 'El precio de compra del proveedor % debe ser mayor a 0', v_id;
    end if;
  end loop;

  select coalesce(array_agg(t.x order by t.x), '{}'::integer[])
    into v_nuevos
    from (
      select (item->>'id_proveedor')::integer as x
        from jsonb_array_elements(coalesce(p_proveedores, '[]'::jsonb)) as item
    ) t;

  select coalesce(array_agg(a order by a), '{}'::integer[])
    into v_anadidos
    from unnest(v_nuevos) as a
   where a <> all(v_actuales);

  select coalesce(array_agg(a order by a), '{}'::integer[])
    into v_eliminados
    from unnest(v_actuales) as a
   where a <> all(v_nuevos);

  select coalesce(array_agg(a order by a), '{}'::integer[])
    into v_comunes
    from unnest(v_nuevos) as a
   where a = any(v_actuales);

  foreach v_id in array v_eliminados loop
    select count(*) into v_compras
      from public.detalle_entrada d
      join public.entrada e on e.id_entrada = d.id_entrada
     where d.id_producto = p_id_producto
       and e.id_proveedor = v_id
       and e.estado = 'registrada';

    if v_compras > 0 then
      select nombre into v_nombre_proveedor
        from public.proveedor
       where id_proveedor = v_id;

      raise exception
        'No se puede desasociar al proveedor "%" del producto: tiene % compra(s) registrada(s)',
        coalesce(v_nombre_proveedor, '#' || v_id::text), v_compras;
    end if;
  end loop;

  foreach v_id in array v_anadidos loop
    select nombre into v_nombre_proveedor
      from public.proveedor
     where id_proveedor = v_id
       and estado = 'activo';

    if v_nombre_proveedor is null then
      select nombre into v_nombre_proveedor
        from public.proveedor
       where id_proveedor = v_id;

      if v_nombre_proveedor is null then
        raise exception 'El proveedor % no existe', v_id;
      else
        raise exception 'El proveedor "%" está inactivo y no se puede asociar', v_nombre_proveedor;
      end if;
    end if;
  end loop;

  update public.producto set
    id_categoria = (p_producto->>'id_categoria')::integer,
    nombre       =  p_producto->>'nombre',
    marca        =  p_producto->>'marca',
    capacidad    =  p_producto->>'capacidad',
    anada        = (p_producto->>'anada')::integer,
    estado       = (p_producto->>'estado')::public.estado_general,
    stock_minimo = (p_producto->>'stock_minimo')::integer,
    precio_venta = (p_producto->>'precio_venta')::numeric,
    updated_at   = now()
  where id_producto = p_id_producto;

  foreach v_id in array v_eliminados loop
    select precio_compra into v_precio_anterior
      from public.producto_proveedor
     where id_producto = p_id_producto and id_proveedor = v_id;

    delete from public.producto_proveedor
     where id_producto = p_id_producto and id_proveedor = v_id;

    insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
    values ('producto_proveedor', p_id_producto, 'anular', v_usuario,
      jsonb_build_object(
        'id_proveedor',  v_id,
        'precio_compra', v_precio_anterior,
        'motivo',        null
      ));
  end loop;

  foreach v_id in array v_anadidos loop
    select (item->>'precio_compra')::numeric
      into v_precio
      from jsonb_array_elements(p_proveedores) as item
     where (item->>'id_proveedor')::integer = v_id
     limit 1;

    insert into public.producto_proveedor
      (id_producto, id_proveedor, precio_compra, fecha_actualizacion)
    values
      (p_id_producto, v_id, v_precio, current_date);

    insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
    values ('producto_proveedor', p_id_producto, 'crear', v_usuario,
      jsonb_build_object(
        'id_proveedor',  v_id,
        'precio_compra', v_precio
      ));
  end loop;

  foreach v_id in array v_comunes loop
    select (item->>'precio_compra')::numeric
      into v_precio
      from jsonb_array_elements(p_proveedores) as item
     where (item->>'id_proveedor')::integer = v_id
     limit 1;

    select precio_compra into v_precio_anterior
      from public.producto_proveedor
     where id_producto = p_id_producto and id_proveedor = v_id;

    if v_precio is distinct from v_precio_anterior then
      update public.producto_proveedor
         set precio_compra        = v_precio,
             fecha_actualizacion  = current_date
       where id_producto = p_id_producto and id_proveedor = v_id;

      insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
      values ('producto_proveedor', p_id_producto, 'editar', v_usuario,
        jsonb_build_object(
          'id_proveedor',     v_id,
          'precio_anterior',  v_precio_anterior,
          'precio_nuevo',     v_precio
        ));
    end if;
  end loop;

  return jsonb_build_object(
    'id_producto',  p_id_producto,
    'anadidos',     to_jsonb(v_anadidos),
    'eliminados',   to_jsonb(v_eliminados),
    'comunes',      to_jsonb(v_comunes)
  );
end;
$$;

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
  if v_usuario is null or not public.puede_gestionar_almacen() then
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
  if v_usuario is null or not public.puede_gestionar_almacen() then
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
  if v_usuario is null or not public.puede_gestionar_almacen() then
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

-- ---------- 6) RPCs de Inventario, Mermas, Ajustes y Kardex ----------

create or replace function public.registrar_documento_merma(
  p_items         jsonb,
  p_observaciones text default null,
  p_ip            text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario      uuid := auth.uid();
  v_fecha        timestamptz := now();
  v_ip           text := coalesce(nullif(trim(coalesce(p_ip, '')), ''), 'no disponible');
  v_item         jsonb;
  v_id_producto  integer;
  v_cantidad     integer;
  v_motivo       text;
  v_stock        integer;
  v_nombre       text;
  v_precio_venta numeric(10,2);
  v_costo        numeric(10,2);
  v_costos       jsonb := '{}'::jsonb;
  v_productos    integer[] := '{}'::integer[];
  v_unidades     integer := 0;
  v_total        numeric(12,2) := 0;
  v_id_doc       integer;
  v_codigo       text;
  v_detalle      jsonb := '[]'::jsonb;
  v_motivos      constant text[] := array['Dañado', 'Vencido', 'Robo', 'Merma Desconocida'];
begin
  if v_usuario is null or not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para registrar mermas';
  end if;

  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'El detalle de la merma no es válido';
  end if;

  for v_item in
    select value from jsonb_array_elements(p_items) order by (value->>'id_producto')::integer
  loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad    := (v_item->>'cantidad')::integer;
    v_motivo      := nullif(trim(coalesce(v_item->>'motivo', '')), '');

    if v_id_producto is null or v_cantidad is null then
      raise exception 'Cada línea debe indicar el producto y la cantidad';
    end if;
    if v_cantidad < 0 then
      raise exception 'Solo se permiten salidas de stock en una merma';
    end if;
    if v_cantidad = 0 then
      continue;
    end if;
    if v_id_producto = any(v_productos) then
      raise exception 'No se puede repetir el mismo producto en una merma';
    end if;
    v_productos := array_append(v_productos, v_id_producto);

    if v_motivo is null or not (v_motivo = any(v_motivos)) then
      raise exception 'Debe seleccionar un motivo para proceder con la merma';
    end if;

    select stock_actual, nombre, precio_venta into v_stock, v_nombre, v_precio_venta
      from public.producto
     where id_producto = v_id_producto and estado = 'activo'
     for update;

    if not found then
      raise exception 'El producto % no existe o está inactivo', v_id_producto;
    end if;
    if v_cantidad > v_stock then
      raise exception 'No se puede mermar una cantidad mayor al stock registrado en el sistema (%: stock %, merma %)',
        v_nombre, v_stock, v_cantidad;
    end if;

    v_costo := coalesce(public.costo_promedio_producto(v_id_producto), v_precio_venta, 0);
    if v_costo is null or v_costo <= 0 then
      raise exception 'El producto % no tiene un costo unitario registrado', v_nombre;
    end if;

    v_costos   := v_costos || jsonb_build_object(v_id_producto::text, v_costo);
    v_unidades := v_unidades + v_cantidad;
    v_total    := v_total + round(v_costo * v_cantidad, 2);
  end loop;

  if v_unidades = 0 then
    raise exception 'Agrega al menos un producto con unidades a mermar';
  end if;

  insert into public.merma_documento
    (id_usuario, fecha, total_unidades, total_perdida, observaciones, ip_registro)
  values
    (v_usuario, v_fecha, v_unidades, v_total,
     nullif(trim(coalesce(p_observaciones, '')), ''), v_ip)
  returning id_documento_merma into v_id_doc;

  v_codigo := 'MER-' || lpad(v_id_doc::text, 6, '0');

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_id_producto := (v_item->>'id_producto')::integer;
    v_cantidad    := (v_item->>'cantidad')::integer;
    v_motivo      := trim(v_item->>'motivo');

    continue when v_cantidad = 0;

    v_costo := (v_costos ->> v_id_producto::text)::numeric;

    insert into public.merma
      (id_producto, id_usuario, cantidad, motivo, fecha, costo_unitario, observaciones, id_documento_merma)
    values
      (v_id_producto, v_usuario, v_cantidad, v_motivo, v_fecha, v_costo,
       nullif(trim(coalesce(p_observaciones, '')), ''), v_id_doc);

    insert into public.movimiento_inventario
      (id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones, id_documento_merma)
    values
      (v_id_producto, v_usuario, 'salida', v_cantidad, v_fecha, 'Merma - ' || v_motivo,
       'Documento de merma ' || v_codigo, v_id_doc);

    update public.producto
       set stock_actual = stock_actual - v_cantidad,
           updated_at = now()
     where id_producto = v_id_producto;

    perform public.sincronizar_alerta_stock(v_id_producto);

    v_detalle := v_detalle || jsonb_build_object(
      'id_producto', v_id_producto,
      'cantidad', v_cantidad,
      'motivo', v_motivo,
      'costo_unitario', v_costo
    );
  end loop;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle, created_at)
  values (
    'merma_documento', v_id_doc, 'crear', v_usuario,
    jsonb_build_object(
      'codigo', v_codigo,
      'fecha_servidor', v_fecha,
      'ip', v_ip,
      'total_unidades', v_unidades,
      'total_perdida', v_total,
      'items', v_detalle
    ),
    v_fecha
  );

  return jsonb_build_object(
    'id_documento_merma', v_id_doc,
    'codigo', v_codigo,
    'total_unidades', v_unidades,
    'total_perdida', v_total
  );
end;
$$;

create or replace function public.registrar_ajuste_especial(
  p_items       jsonb,
  p_observacion text default null,
  p_ip          text default null,
  p_estacion    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario           uuid := auth.uid();
  v_id_documento      integer;
  v_item              jsonb;
  v_items_calculados  jsonb := '[]'::jsonb;
  v_id_producto       integer;
  v_stock_fisico      integer;
  v_motivo            text;
  v_stock_actual      integer;
  v_estado            public.estado_general;
  v_costo             numeric(10,2);
  v_diferencia        integer;
  v_impacto           numeric(12,2);
  v_impacto_total     numeric(12,2) := 0;
  v_lineas            integer := 0;
  v_productos         integer[] := '{}'::integer[];
  v_id_ajuste         integer;
  v_id_movimiento     integer;
  v_motivos_sobrante  constant text[] := array[
    'Sobrante de Inventario',
    'Devolución de cliente no registrada',
    'Reclasificación de Código',
    'Error de registro previo'
  ];
  v_motivos_faltante  constant text[] := array[
    'Faltante de Inventario',
    'Consumo Interno / Muestras',
    'Merma no registrada',
    'Reclasificación de Código',
    'Error de registro previo'
  ];
begin
  if v_usuario is null or not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para registrar ajustes especiales';
  end if;

  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'Los ítems del ajuste deben ser un array JSON';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Agrega al menos un producto al ajuste';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'No puedes agregar más de 200 productos en un ajuste';
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_items)
    order by
      case
        when (value->>'id_producto') ~ '^\d+$' then (value->>'id_producto')::integer
        else 2147483647
      end
  loop
    begin
      v_id_producto  := (v_item->>'id_producto')::integer;
      v_stock_fisico := (v_item->>'stock_fisico')::integer;
      v_motivo       := trim(coalesce(v_item->>'motivo', ''));
    exception when others then
      raise exception 'Cada detalle debe incluir id_producto, stock_fisico y motivo válidos';
    end;

    if v_id_producto is null or v_id_producto <= 0 then
      raise exception 'Selecciona un producto';
    end if;
    if v_stock_fisico is null or v_stock_fisico < 0 then
      raise exception 'No se puede realizar un ajuste de salida mayor al stock registrado en el sistema';
    end if;

    if v_id_producto = any(v_productos) then
      raise exception 'No se puede repetir el mismo producto en un ajuste';
    end if;
    v_productos := array_append(v_productos, v_id_producto);

    select stock_actual, estado
      into v_stock_actual, v_estado
      from public.producto
     where id_producto = v_id_producto
     for update;

    if not found then
      raise exception 'El producto % no existe', v_id_producto;
    end if;
    if v_estado <> 'activo' then
      raise exception 'El producto % está inactivo', v_id_producto;
    end if;

    v_costo := public.costo_promedio_producto(v_id_producto);
    v_diferencia := v_stock_fisico - v_stock_actual;

    if v_diferencia > 0 and not (v_motivo = any(v_motivos_sobrante)) then
      raise exception 'Debe seleccionar un motivo de ajuste válido para cada producto afectado';
    elsif v_diferencia < 0 and not (v_motivo = any(v_motivos_faltante)) then
      raise exception 'Debe seleccionar un motivo de ajuste válido para cada producto afectado';
    end if;

    v_impacto := coalesce(v_costo, 0) * v_diferencia;

    v_items_calculados := v_items_calculados || jsonb_build_object(
      'id_producto',    v_id_producto,
      'stock_fisico',   v_stock_fisico,
      'stock_anterior', v_stock_actual,
      'costo_unitario', v_costo,
      'diferencia',     v_diferencia,
      'impacto',        v_impacto,
      'motivo',         v_motivo
    );

    if v_diferencia <> 0 then
      v_lineas        := v_lineas + 1;
      v_impacto_total := v_impacto_total + v_impacto;
    end if;
  end loop;

  if v_lineas = 0 then
    raise exception 'No hay diferencias para aplicar';
  end if;

  insert into public.documento_ajuste (
    id_usuario, ip_registro, estacion, observacion,
    lineas_procesadas, impacto_financiero
  ) values (
    v_usuario,
    nullif(trim(coalesce(p_ip, '')), ''),
    nullif(trim(coalesce(p_estacion, '')), ''),
    nullif(trim(coalesce(p_observacion, '')), ''),
    v_lineas,
    v_impacto_total
  ) returning id_documento into v_id_documento;

  for v_item in select value from jsonb_array_elements(v_items_calculados) loop
    if (v_item->>'diferencia')::integer = 0 then
      continue;
    end if;

    v_id_producto  := (v_item->>'id_producto')::integer;
    v_stock_fisico := (v_item->>'stock_fisico')::integer;
    v_stock_actual := (v_item->>'stock_anterior')::integer;
    v_motivo       := v_item->>'motivo';
    v_costo        := (v_item->>'costo_unitario')::numeric;
    v_diferencia   := (v_item->>'diferencia')::integer;
    v_impacto      := (v_item->>'impacto')::numeric;

    insert into public.ajuste_inventario (
      id_producto, id_usuario,
      stock_anterior, stock_fisico, diferencia,
      motivo, fecha, observaciones,
      id_documento, costo_unitario, impacto
    ) values (
      v_id_producto, v_usuario,
      v_stock_actual, v_stock_fisico, v_diferencia,
      v_motivo, now(), nullif(trim(coalesce(p_observacion, '')), ''),
      v_id_documento, v_costo, v_impacto
    ) returning id_ajuste into v_id_ajuste;

    insert into public.movimiento_inventario (
      id_producto, id_usuario, tipo, cantidad, fecha, motivo, observaciones,
      id_documento_ajuste
    ) values (
      v_id_producto, v_usuario,
      (case when v_diferencia > 0 then 'entrada' else 'salida' end)::public.tipo_movimiento,
      abs(v_diferencia),
      now(),
      'Ajuste especial · ' || v_motivo,
      'Documento #' || v_id_documento,
      v_id_documento
    ) returning id_movimiento into v_id_movimiento;

    update public.ajuste_inventario
       set id_movimiento = v_id_movimiento
     where id_ajuste = v_id_ajuste;

    update public.producto
       set stock_actual = v_stock_fisico,
           updated_at   = now()
     where id_producto = v_id_producto;

    perform public.sincronizar_alerta_stock(v_id_producto);
  end loop;

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'documento_ajuste',
    v_id_documento,
    'crear',
    v_usuario,
    jsonb_build_object(
      'lineas',   v_lineas,
      'impacto',  v_impacto_total,
      'ip',       nullif(trim(coalesce(p_ip, '')), ''),
      'estacion', nullif(trim(coalesce(p_estacion, '')), '')
    )
  );

  return jsonb_build_object(
    'id_documento', v_id_documento,
    'lineas',       v_lineas,
    'impacto',      v_impacto_total
  );
end;
$$;

create or replace function public.consultar_kardex_producto(
  p_id_producto integer,
  p_desde       date default null,
  p_hasta       date default null
)
returns table (
  id_movimiento    integer,
  fecha            timestamptz,
  numero_documento text,
  detalle_motivo   text,
  entrada          integer,
  salida           integer,
  saldo_fisico     bigint,
  costo_unitario   numeric,
  saldo_valorizado numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para consultar el Kardex';
  end if;
  if p_id_producto is null or not exists (select 1 from public.producto where id_producto = p_id_producto) then
    raise exception 'El producto seleccionado no existe';
  end if;
  if p_desde is not null and p_hasta is not null and p_desde > p_hasta then
    raise exception 'La fecha desde no puede ser posterior a la fecha hasta';
  end if;
  return query
  with base as (
    select
      m.id_movimiento,
      m.fecha,
      m.tipo::text as tipo,
      m.cantidad,
      coalesce(m.costo_unitario, 0)::numeric as costo,
      case
        when m.id_entrada is not null then
          'Compra - ' || coalesce(pr.nombre, 'Proveedor')
        when m.id_venta is not null then 'Venta comercial'
        else m.motivo
      end::text as detalle,
      case
        when m.id_entrada is not null then nullif(concat_ws('-', e.serie, e.numero), '')
        when m.id_venta is not null then nullif(concat_ws('-', ve.serie, ve.correlativo), '')
        when m.id_documento_merma is not null then 'MER-' || lpad(m.id_documento_merma::text, 6, '0')
        when m.id_documento_ajuste is not null then 'AJU-' || lpad(m.id_documento_ajuste::text, 6, '0')
        else 'MOV-' || lpad(m.id_movimiento::text, 6, '0')
      end::text as documento
    from public.movimiento_inventario m
    left join public.entrada e on e.id_entrada = m.id_entrada
    left join public.proveedor pr on pr.id_proveedor = e.id_proveedor
    left join public.venta ve on ve.id_venta = m.id_venta
    where m.id_producto = p_id_producto
  ), calculado as (
    select
      b.*,
      sum(case when b.tipo = 'entrada' then b.cantidad else -b.cantidad end)
        over (order by b.fecha, b.id_movimiento rows between unbounded preceding and current row) as saldo,
      sum(case when b.tipo = 'entrada' then b.cantidad * b.costo else -b.cantidad * b.costo end)
        over (order by b.fecha, b.id_movimiento rows between unbounded preceding and current row) as valorizado
    from base b
  )
  select
    c.id_movimiento,
    c.fecha,
    c.documento,
    c.detalle,
    case when c.tipo = 'entrada' then c.cantidad else 0 end,
    case when c.tipo = 'salida' then c.cantidad else 0 end,
    c.saldo,
    c.costo,
    round(c.valorizado, 2)
  from calculado c
  where (p_desde is null or c.fecha >= (p_desde::timestamp at time zone 'America/Lima'))
    and (p_hasta is null or c.fecha < ((p_hasta::timestamp + interval '1 day') at time zone 'America/Lima'))
  order by c.fecha, c.id_movimiento;
end;
$$;

-- RPCs legacy de inventario (restringir de usuario_registrado() a puede_gestionar_almacen())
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
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para registrar movimientos de inventario';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor a 0';
  end if;
  if p_fecha > now() + interval '1 minute' then
    raise exception 'La fecha no puede ser futura';
  end if;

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
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para registrar mermas';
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
  if not public.puede_gestionar_almacen() then
    raise exception 'No tienes permiso para registrar ajustes';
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

-- ---------- 7) Recargar caché de PostgREST ----------
notify pgrst, 'reload schema';