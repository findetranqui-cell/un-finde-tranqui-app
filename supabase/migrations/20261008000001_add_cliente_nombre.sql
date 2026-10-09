-- =============================================================================
-- Añade `cliente_nombre` a venta + reglas SUNAT del artículo 4.7
-- + columna generada `serie_correlativo` para búsqueda
--
-- Reglas implementadas:
--   1. Si hay documento de cliente → obligatorio nombre/razón social.
--   2. Si el total ≥ S/ 700 → obligatorio documento + nombre (validado en RPC).
--   3. RUC → obligatoria razón social (además del número).
--
-- Requiere que 20261008000000_rpc_ventas.sql ya esté aplicada.
-- =============================================================================

-- ---------- Nuevas columnas ----------

alter table public.venta
  add column if not exists cliente_nombre varchar(200);

-- Columna generada para búsquedas por "B001-00000042". Null si falta serie o correlativo.
alter table public.venta
  add column if not exists serie_correlativo varchar(35)
    generated always as (serie || '-' || correlativo) stored;

create index if not exists ix_venta_serie_correlativo on public.venta (serie_correlativo);

-- ---------- Constraints de dominio ----------

alter table public.venta drop constraint if exists chk_venta_doc_cliente;
alter table public.venta
  add constraint chk_venta_doc_cliente check (
    cliente_documento is null
    or (tipo_doc_cliente = 'DNI' and cliente_documento ~ '^[0-9]{8}$')
    or (tipo_doc_cliente = 'RUC' and cliente_documento ~ '^(1[0-5]|2[0-5])[0-9]{9}$')
  );

-- Si se identifica al cliente (hay documento), debe haber nombre/razón social.
alter table public.venta drop constraint if exists chk_venta_cliente_nombre;
alter table public.venta
  add constraint chk_venta_cliente_nombre check (
    cliente_documento is null or cliente_nombre is not null
  );

-- ---------- RPC: registrar_venta (firma cambia → drop + create) ----------

drop function if exists public.registrar_venta(
  varchar, public.tipo_doc_cliente, varchar, public.forma_pago,
  varchar, varchar, varchar, jsonb
);

create or replace function public.registrar_venta(
  p_serie              varchar,
  p_tipo_doc_cliente   public.tipo_doc_cliente,
  p_cliente_documento  varchar,
  p_cliente_nombre     varchar,
  p_forma_pago         public.forma_pago,
  p_observacion        varchar,
  p_ip                 varchar,
  p_estacion           varchar,
  p_items              jsonb
)
returns table (id_venta integer, serie varchar, correlativo varchar, total numeric)
language plpgsql security invoker
set search_path = public
as $$
declare
  v_usuario   integer := public.usuario_actual_id();
  v_id_venta  integer;
  v_corr      integer;
  v_corr_str  varchar(20);
  v_item      jsonb;
  v_id_prod   integer;
  v_cant      integer;
  v_precio    numeric(10,2);
  v_desc      numeric(5,2);
  v_isc_pct   numeric(5,2);
  v_base      numeric(10,2);
  v_linea_igv numeric(10,2);
  v_linea_isc numeric(10,2);
  v_linea_tot numeric(10,2);
  v_subtotal  numeric(10,2) := 0;
  v_igv       numeric(10,2) := 0;
  v_isc       numeric(10,2) := 0;
  v_total     numeric(10,2) := 0;
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa o tu usuario no está registrado';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta debe tener al menos una línea';
  end if;

  v_corr := public.siguiente_correlativo('venta', p_serie);
  v_corr_str := lpad(v_corr::text, 8, '0');

  insert into public.venta (
    id_usuario, serie, correlativo, tipo_doc_cliente, cliente_documento, cliente_nombre,
    forma_pago, observacion, ip_registro, estacion
  ) values (
    v_usuario, p_serie, v_corr_str, p_tipo_doc_cliente,
    nullif(trim(coalesce(p_cliente_documento, '')), ''),
    nullif(trim(coalesce(p_cliente_nombre, '')), ''),
    p_forma_pago, nullif(p_observacion, ''), p_ip, p_estacion
  ) returning venta.id_venta into v_id_venta;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_id_prod := (v_item->>'id_producto')::integer;
    v_cant    := (v_item->>'cantidad')::integer;
    v_precio  := (v_item->>'precio_unitario')::numeric;
    v_desc    := coalesce((v_item->>'descuento_pct')::numeric, 0);

    if v_cant is null or v_cant <= 0 then
      raise exception 'Cantidad inválida en una línea';
    end if;

    select isc_pct into v_isc_pct from public.producto where id_producto = v_id_prod;
    if v_isc_pct is null then
      raise exception 'El producto % no existe', v_id_prod;
    end if;

    v_base      := round(v_precio * v_cant * (1 - v_desc/100.0), 2);
    v_linea_igv := round(v_base * 0.18, 2);
    v_linea_isc := round(v_base * v_isc_pct / 100.0, 2);
    v_linea_tot := v_base + v_linea_igv + v_linea_isc;

    insert into public.detalle_venta
      (id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal)
    values
      (v_id_venta, v_id_prod, v_cant, v_precio, v_desc, v_base);

    insert into public.movimiento_inventario
      (id_producto, tipo, cantidad, id_venta, motivo, id_usuario, ip, estacion)
    values
      (v_id_prod, 'salida', v_cant, v_id_venta, 'Venta', v_usuario, p_ip, p_estacion);

    v_subtotal := v_subtotal + v_base;
    v_igv      := v_igv + v_linea_igv;
    v_isc      := v_isc + v_linea_isc;
    v_total    := v_total + v_linea_tot;
  end loop;

  -- Regla SUNAT (art. 4.7 del RCP): boleta ≥ S/ 700 requiere DNI + apellidos y nombres
  if v_total >= 700 then
    if p_tipo_doc_cliente is null then
      raise exception 'Ventas de S/ 700 o más requieren identificar al cliente (DNI)';
    end if;
    if p_cliente_documento is null or trim(p_cliente_documento) = '' then
      raise exception 'Ventas de S/ 700 o más requieren el documento del cliente';
    end if;
    if p_cliente_nombre is null or trim(p_cliente_nombre) = '' then
      raise exception 'Ventas de S/ 700 o más requieren apellidos y nombres del cliente';
    end if;
  end if;

  -- Regla SUNAT: si el documento es RUC → obligatoria razón social
  if p_tipo_doc_cliente = 'RUC'
     and (p_cliente_nombre is null or trim(p_cliente_nombre) = '') then
    raise exception 'Ventas con RUC requieren la razón social del cliente';
  end if;

  update public.venta
     set subtotal = v_subtotal, igv = v_igv, isc = v_isc, total = v_total
   where id_venta = v_id_venta;

  insert into public.auditoria
    (tabla, id_registro, accion, id_usuario, usuario_nombre, ip, estacion, detalle)
  select 'venta', v_id_venta, 'crear', v_usuario, u.nombre, p_ip, p_estacion,
         'Venta ' || p_serie || '-' || v_corr_str
  from public.usuario u where u.id_usuario = v_usuario;

  return query select v_id_venta, p_serie, v_corr_str, v_total;
end;
$$;

-- ---------- RPC: editar_venta (firma cambia → drop + create) ----------

drop function if exists public.editar_venta(
  integer, public.tipo_doc_cliente, varchar, public.forma_pago,
  varchar, varchar, varchar, jsonb
);

create or replace function public.editar_venta(
  p_id_venta           integer,
  p_tipo_doc_cliente   public.tipo_doc_cliente,
  p_cliente_documento  varchar,
  p_cliente_nombre     varchar,
  p_forma_pago         public.forma_pago,
  p_observacion        varchar,
  p_ip                 varchar,
  p_estacion           varchar,
  p_items              jsonb
)
returns integer
language plpgsql security invoker
set search_path = public
as $$
declare
  v_usuario    integer := public.usuario_actual_id();
  v_estado     public.estado_documento;
  v_item       jsonb;
  v_id_prod    integer;
  v_cant       integer;
  v_precio     numeric(10,2);
  v_desc       numeric(5,2);
  v_isc_pct    numeric(5,2);
  v_base       numeric(10,2);
  v_linea_igv  numeric(10,2);
  v_linea_isc  numeric(10,2);
  v_linea_tot  numeric(10,2);
  v_subtotal   numeric(10,2) := 0;
  v_igv        numeric(10,2) := 0;
  v_isc        numeric(10,2) := 0;
  v_total      numeric(10,2) := 0;
  m            record;
begin
  if v_usuario is null then
    raise exception 'No hay sesión activa o tu usuario no está registrado';
  end if;

  select estado into v_estado from public.venta where id_venta = p_id_venta;
  if v_estado is null then
    raise exception 'La venta % no existe', p_id_venta;
  end if;
  if v_estado = 'anulado' then
    raise exception 'No se puede editar una venta anulada';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta debe tener al menos una línea';
  end if;

  -- Revertir movimientos activos
  for m in
    select mv.id_movimiento, mv.id_producto, mv.cantidad
    from public.movimiento_inventario mv
    where mv.id_venta = p_id_venta
      and mv.tipo = 'salida'
      and mv.id_movimiento_origen is null
      and not exists (
        select 1 from public.movimiento_inventario r
        where r.id_movimiento_origen = mv.id_movimiento
      )
  loop
    insert into public.movimiento_inventario
      (id_producto, tipo, cantidad, id_venta, id_movimiento_origen, motivo, motivo_especial,
       id_usuario, ip, estacion)
    values
      (m.id_producto, 'entrada', m.cantidad, p_id_venta, m.id_movimiento,
       'Reversa por edición de venta', 'reversion_edicion',
       v_usuario, p_ip, p_estacion);
  end loop;

  update public.detalle_venta
     set estado = 'anulado'
   where id_venta = p_id_venta and estado = 'activo';

  update public.venta
     set tipo_doc_cliente  = p_tipo_doc_cliente,
         cliente_documento = nullif(trim(coalesce(p_cliente_documento, '')), ''),
         cliente_nombre    = nullif(trim(coalesce(p_cliente_nombre, '')), ''),
         forma_pago        = p_forma_pago,
         observacion       = nullif(p_observacion, ''),
         updated_at        = now()
   where id_venta = p_id_venta;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_id_prod := (v_item->>'id_producto')::integer;
    v_cant    := (v_item->>'cantidad')::integer;
    v_precio  := (v_item->>'precio_unitario')::numeric;
    v_desc    := coalesce((v_item->>'descuento_pct')::numeric, 0);

    if v_cant is null or v_cant <= 0 then
      raise exception 'Cantidad inválida en una línea';
    end if;

    select isc_pct into v_isc_pct from public.producto where id_producto = v_id_prod;
    if v_isc_pct is null then
      raise exception 'El producto % no existe', v_id_prod;
    end if;

    v_base      := round(v_precio * v_cant * (1 - v_desc/100.0), 2);
    v_linea_igv := round(v_base * 0.18, 2);
    v_linea_isc := round(v_base * v_isc_pct / 100.0, 2);
    v_linea_tot := v_base + v_linea_igv + v_linea_isc;

    insert into public.detalle_venta
      (id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal)
    values
      (p_id_venta, v_id_prod, v_cant, v_precio, v_desc, v_base);

    insert into public.movimiento_inventario
      (id_producto, tipo, cantidad, id_venta, motivo, id_usuario, ip, estacion)
    values
      (v_id_prod, 'salida', v_cant, p_id_venta, 'Venta (reeditada)', v_usuario, p_ip, p_estacion);

    v_subtotal := v_subtotal + v_base;
    v_igv      := v_igv + v_linea_igv;
    v_isc      := v_isc + v_linea_isc;
    v_total    := v_total + v_linea_tot;
  end loop;

  -- Mismas reglas SUNAT que en registrar_venta
  if v_total >= 700 then
    if p_tipo_doc_cliente is null
       or p_cliente_documento is null or trim(p_cliente_documento) = ''
       or p_cliente_nombre is null or trim(p_cliente_nombre) = '' then
      raise exception 'Ventas de S/ 700 o más requieren DNI y apellidos/nombres del cliente';
    end if;
  end if;
  if p_tipo_doc_cliente = 'RUC'
     and (p_cliente_nombre is null or trim(p_cliente_nombre) = '') then
    raise exception 'Ventas con RUC requieren la razón social del cliente';
  end if;

  update public.venta
     set subtotal = v_subtotal, igv = v_igv, isc = v_isc, total = v_total
   where id_venta = p_id_venta;

  insert into public.auditoria
    (tabla, id_registro, accion, id_usuario, usuario_nombre, ip, estacion, detalle)
  select 'venta', p_id_venta, 'editar', v_usuario, u.nombre, p_ip, p_estacion, 'Venta editada'
  from public.usuario u where u.id_usuario = v_usuario;

  return p_id_venta;
end;
$$;

-- ---------- Permisos ----------

revoke execute on function public.registrar_venta(
  varchar, public.tipo_doc_cliente, varchar, varchar, public.forma_pago,
  varchar, varchar, varchar, jsonb
) from public, anon;
revoke execute on function public.editar_venta(
  integer, public.tipo_doc_cliente, varchar, varchar, public.forma_pago,
  varchar, varchar, varchar, jsonb
) from public, anon;

grant execute on function public.registrar_venta(
  varchar, public.tipo_doc_cliente, varchar, varchar, public.forma_pago,
  varchar, varchar, varchar, jsonb
) to authenticated;
grant execute on function public.editar_venta(
  integer, public.tipo_doc_cliente, varchar, varchar, public.forma_pago,
  varchar, varchar, varchar, jsonb
) to authenticated;
