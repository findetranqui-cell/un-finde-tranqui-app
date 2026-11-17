-- UT-357
-- Eliminación lógica de productos mediante el estado `fuera_de_uso`.

-- `estado_general` es compartido por varias entidades. El valor nuevo se usa
-- exclusivamente en producto; las RPC de categorías y proveedores continúan
-- aceptando solo activo/inactivo.
alter type public.estado_general add value if not exists 'fuera_de_uso';

alter table public.auditoria drop constraint if exists auditoria_accion_check;
alter table public.auditoria
  add constraint auditoria_accion_check
  check (accion in ('crear', 'editar', 'anular', 'baja', 'reactivar', 'eliminar'));

-- La baja temporal continúa siendo reversible, pero nunca puede rescatar un
-- producto que ya fue eliminado lógicamente.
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

create or replace function public.eliminar_producto_logicamente(
  p_id_producto integer,
  p_motivo text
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
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede eliminar un producto';
  end if;

  if v_motivo is null or length(v_motivo) < 5 then
    raise exception 'Indica un motivo de eliminación de al menos 5 caracteres';
  end if;

  select * into v_producto
    from public.producto
   where id_producto = p_id_producto
   for update;
  if not found then
    raise exception 'El producto no existe';
  end if;

  if v_producto.estado::text = 'fuera_de_uso' then
    raise exception 'El producto ya fue eliminado';
  end if;

  update public.producto
     set estado = 'fuera_de_uso'::public.estado_general,
         updated_at = now()
   where id_producto = p_id_producto;

  update public.alerta_stock
     set estado = 'resuelta',
         fecha_resolucion = now()
   where id_producto = p_id_producto
     and estado = 'activa';

  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values (
    'producto',
    p_id_producto,
    'eliminar',
    v_usuario,
    jsonb_build_object(
      'estado_anterior', v_producto.estado::text,
      'estado_nuevo', 'fuera_de_uso',
      'motivo', v_motivo,
      'nombre', v_producto.nombre,
      'marca', v_producto.marca,
      'capacidad', v_producto.capacidad
    )
  );

  return jsonb_build_object(
    'id_producto', p_id_producto,
    'estado', 'fuera_de_uso'
  );
end;
$$;

comment on function public.eliminar_producto_logicamente(integer, text) is
  'Oculta definitivamente un producto de la operación sin borrar su historial.';

revoke execute on function public.eliminar_producto_logicamente(integer, text) from public, anon;
grant execute on function public.eliminar_producto_logicamente(integer, text) to authenticated;

-- El dashboard es una pantalla operativa: los productos fuera de uso no se
-- muestran, aunque sus ventas permanezcan disponibles en cada boleta.
create or replace function public.ventas_por_producto(
  p_desde date,
  p_hasta date,
  p_limite integer default 10
)
returns table (
  id_producto integer,
  nombre varchar,
  marca varchar,
  capacidad varchar,
  cantidad_vendida bigint,
  stock_actual integer,
  stock_minimo integer,
  precio_venta numeric
)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar productos más vendidos';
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
  if p_limite is null or p_limite < 1 or p_limite > 50 then
    raise exception 'El límite debe estar entre 1 y 50';
  end if;

  return query
  select
    p.id_producto,
    p.nombre,
    p.marca,
    p.capacidad,
    sum(dv.cantidad)::bigint,
    p.stock_actual,
    p.stock_minimo,
    p.precio_venta
  from public.detalle_venta dv
  join public.venta v on v.id_venta = dv.id_venta
  join public.producto p on p.id_producto = dv.id_producto
  where dv.estado = 'activo'
    and v.estado = 'activo'
    and p.estado::text <> 'fuera_de_uso'
    and v.fecha_documento between p_desde and p_hasta
  group by p.id_producto, p.nombre, p.marca, p.capacidad,
           p.stock_actual, p.stock_minimo, p.precio_venta
  order by sum(dv.cantidad) desc, p.nombre
  limit p_limite;
end;
$$;

notify pgrst, 'reload schema';
