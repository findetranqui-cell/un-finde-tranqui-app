-- UT-357: limpieza segura de registros antiguos.
-- Nunca se eliminan filas: tras la depuración pasan a `fuera_de_uso` y
-- conservan sus relaciones e historial documental.

-- La migración anterior permite el valor para productos; se repite de forma
-- idempotente porque el enum es compartido por producto y proveedor.
alter type public.estado_general add value if not exists 'fuera_de_uso';

alter table public.auditoria drop constraint if exists auditoria_accion_check;
alter table public.auditoria
  add constraint auditoria_accion_check
  check (accion in ('crear', 'editar', 'anular', 'baja', 'reactivar', 'eliminar'));

-- Solo aparecen registros actualmente inactivos cuya última baja ocurrió hace
-- más de dos meses. La fecha se toma de auditoria, no de updated_at, porque
-- editar otros datos no debe reiniciar el plazo de depuración.
create or replace function public.candidatos_limpieza_registros(
  p_meses integer default 2
)
returns table (
  tipo text,
  id_registro integer,
  nombre text,
  detalle text,
  fecha_baja timestamptz,
  dias_inactivo integer,
  motivo text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limite timestamptz;
begin
  if auth.uid() is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede consultar la limpieza de registros';
  end if;
  if p_meses is null or p_meses < 1 or p_meses > 24 then
    raise exception 'El plazo debe estar entre 1 y 24 meses';
  end if;
  v_limite := now() - make_interval(months => p_meses);

  return query
  select c.tipo, c.id_registro, c.nombre, c.detalle, c.fecha_baja, c.dias_inactivo, c.motivo
  from (
    select
      'producto'::text as tipo,
      p.id_producto as id_registro,
      p.nombre::text as nombre,
      concat_ws(' · ', p.marca, p.capacidad) as detalle,
      a.created_at as fecha_baja,
      floor(extract(epoch from (now() - a.created_at)) / 86400)::integer as dias_inactivo,
      nullif(a.detalle->>'motivo', '') as motivo
    from public.producto p
    join lateral (
      select au.created_at, au.detalle
        from public.auditoria au
       where au.tabla = 'producto'
         and au.id_registro = p.id_producto
         and au.accion = 'baja'
       order by au.created_at desc
       limit 1
    ) a on true
    where p.estado::text = 'inactivo'
      and a.created_at < v_limite

    union all

    select
      'proveedor'::text as tipo,
      pr.id_proveedor as id_registro,
      pr.nombre::text as nombre,
      concat_ws(' · ', nullif(pr.ruc, ''), nullif(pr.email, '')) as detalle,
      a.created_at as fecha_baja,
      floor(extract(epoch from (now() - a.created_at)) / 86400)::integer as dias_inactivo,
      nullif(a.detalle->>'motivo', '') as motivo
    from public.proveedor pr
    join lateral (
      select au.created_at, au.detalle
        from public.auditoria au
       where au.tabla = 'proveedor'
         and au.id_registro = pr.id_proveedor
         and au.accion = 'baja'
       order by au.created_at desc
       limit 1
    ) a on true
    where pr.estado::text = 'inactivo'
      and a.created_at < v_limite
  ) c
  order by c.fecha_baja asc, c.tipo, c.id_registro;
end;
$$;

revoke execute on function public.candidatos_limpieza_registros(integer) from public, anon;
grant execute on function public.candidatos_limpieza_registros(integer) to authenticated;

create or replace function public.depurar_producto(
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
  v_baja timestamptz;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede depurar un producto';
  end if;
  if v_motivo is null or length(v_motivo) < 5 then
    raise exception 'Indica un motivo de depuración de al menos 5 caracteres';
  end if;
  select * into v_producto from public.producto where id_producto = p_id_producto for update;
  if not found then raise exception 'El producto no existe'; end if;
  if v_producto.estado::text <> 'inactivo' then
    raise exception 'Solo se pueden depurar productos inactivos';
  end if;
  select max(au.created_at) into v_baja
    from public.auditoria au
   where au.tabla = 'producto' and au.id_registro = p_id_producto and au.accion = 'baja';
  if v_baja is null or v_baja >= now() - interval '2 months' then
    raise exception 'El producto debe llevar más de dos meses inactivo';
  end if;
  update public.producto
     set estado = 'fuera_de_uso'::public.estado_general, updated_at = now()
   where id_producto = p_id_producto;
  update public.alerta_stock set estado = 'resuelta', fecha_resolucion = now()
   where id_producto = p_id_producto and estado = 'activa';
  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values ('producto', p_id_producto, 'eliminar', v_usuario,
    jsonb_build_object('estado_anterior', 'inactivo', 'estado_nuevo', 'fuera_de_uso',
      'motivo', v_motivo, 'fecha_baja', v_baja));
  return jsonb_build_object('id_producto', p_id_producto, 'estado', 'fuera_de_uso');
end;
$$;

create or replace function public.depurar_proveedor(
  p_id_proveedor integer,
  p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_proveedor public.proveedor%rowtype;
  v_baja timestamptz;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if v_usuario is null or not public.es_administrador() then
    raise exception 'Solo un administrador activo puede depurar un proveedor';
  end if;
  if v_motivo is null or length(v_motivo) < 5 then
    raise exception 'Indica un motivo de depuración de al menos 5 caracteres';
  end if;
  select * into v_proveedor from public.proveedor where id_proveedor = p_id_proveedor for update;
  if not found then raise exception 'El proveedor no existe'; end if;
  if v_proveedor.estado::text <> 'inactivo' then
    raise exception 'Solo se pueden depurar proveedores inactivos';
  end if;
  select max(au.created_at) into v_baja
    from public.auditoria au
   where au.tabla = 'proveedor' and au.id_registro = p_id_proveedor and au.accion = 'baja';
  if v_baja is null or v_baja >= now() - interval '2 months' then
    raise exception 'El proveedor debe llevar más de dos meses inactivo';
  end if;
  update public.proveedor
     set estado = 'fuera_de_uso'::public.estado_general, updated_at = now()
   where id_proveedor = p_id_proveedor;
  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values ('proveedor', p_id_proveedor, 'eliminar', v_usuario,
    jsonb_build_object('estado_anterior', 'inactivo', 'estado_nuevo', 'fuera_de_uso',
      'motivo', v_motivo, 'fecha_baja', v_baja));
  return jsonb_build_object('id_proveedor', p_id_proveedor, 'estado', 'fuera_de_uso');
end;
$$;

-- Compatibilidad con el endpoint antiguo: ya no permite eliminar antes del
-- plazo ni elimina físicamente; delega en el mismo flujo seguro.
create or replace function public.eliminar_producto_logicamente(
  p_id_producto integer,
  p_motivo text
)
returns jsonb
language sql
security definer
set search_path = public
as $$ select public.depurar_producto($1, $2); $$;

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
  if v_usuario is null or not public.es_administrador() then raise exception 'Solo un administrador activo puede cambiar el estado de un proveedor'; end if;
  if p_estado not in ('activo', 'inactivo') then raise exception 'Estado de proveedor inválido'; end if;
  if p_estado = 'inactivo' and (v_motivo is null or length(v_motivo) < 5) then raise exception 'Indica un motivo de baja de al menos 5 caracteres'; end if;
  select * into v_proveedor from public.proveedor where id_proveedor = p_id_proveedor for update;
  if not found then raise exception 'El proveedor no existe'; end if;
  if v_proveedor.estado::text = 'fuera_de_uso' then raise exception 'El proveedor fue depurado y no se puede reactivar'; end if;
  if v_proveedor.estado::text = p_estado then raise exception 'El proveedor ya se encuentra en ese estado'; end if;
  v_accion := case when p_estado = 'inactivo' then 'baja' else 'reactivar' end;
  update public.proveedor set estado = p_estado::public.estado_general, updated_at = now() where id_proveedor = p_id_proveedor;
  insert into public.auditoria (tabla, id_registro, accion, id_usuario, detalle)
  values ('proveedor', p_id_proveedor, v_accion, v_usuario,
    jsonb_build_object('estado_anterior', v_proveedor.estado::text, 'estado_nuevo', p_estado, 'motivo', v_motivo));
  return jsonb_build_object('id_proveedor', p_id_proveedor, 'estado', p_estado);
end;
$$;

revoke execute on function public.depurar_producto(integer, text) from public, anon;
revoke execute on function public.depurar_proveedor(integer, text) from public, anon;
grant execute on function public.depurar_producto(integer, text) to authenticated;
grant execute on function public.depurar_proveedor(integer, text) to authenticated;
notify pgrst, 'reload schema';
