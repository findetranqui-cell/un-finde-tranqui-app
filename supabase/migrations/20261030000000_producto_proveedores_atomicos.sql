-- =============================================================================
-- UT-27 · Asociar proveedores a productos (actualización atómica)
--
-- Este archivo implementa la escritura transaccional que usa
-- PUT /api/productos/:id para actualizar el producto y sus asociaciones de
-- proveedores en una sola operación.
--
-- Decisiones de alcance (Fase 1 confirmada):
--   * El endpoint mantiene el contrato "replace-all" (Opción A): recibe el
--     producto completo y el array de proveedores; el backend calcula el diff.
--   * Las validaciones de negocio (proveedor activo, sin compras registradas)
--     viven aquí, no en TypeScript, para que sean atómicas y auditadas
--     (Decisiones 5b y 6).
--   * POST /api/productos NO usa esta RPC (decisión A1): en creación no hay
--     pares previos ni compras; guardarProveedores() en TS con un guard
--     defensivo es suficiente.
--
-- Reglas implementadas:
--   1) Solo un administrador activo puede ejecutar la RPC.
--   2) El producto debe existir (FOR UPDATE para serializar con otros PUT).
--   3) Pares nuevos: el proveedor debe existir y estar activo; el
--      precio_compra debe ser > 0.
--   4) Pares eliminados: no puede existir un detalle_entrada con
--      entrada.estado = 'registrada' del par producto-proveedor. Las compras
--      anuladas NO bloquean (Decisión 3b).
--   5) Pares que solo cambian el precio: se actualiza la fila (no se borra y
--      reinserta) para conservar id_producto_proveedor y created_at.
--   6) Cada alta, baja o cambio de precio genera una fila en auditoria con
--      accion ∈ {'crear', 'anular', 'editar'}. El enum ya admitía esos
--      valores; no hay que ampliarlo.
--   7) Si el payload nuevo incluye un proveedor inactivo que YA estaba
--      asociado, se conserva (Decisión 4b). Solo se rechazan los inactivos
--      que se intentan AÑADIR en esta llamada.
--
-- Errores de dominio (RAISE EXCEPTION) llegan con P0001 y se traducen a
-- HTTP 400 en src/lib/productos.ts (errorBD). Esta migración NO maneja esa
-- traducción; solo produce el mensaje legible.
--
-- Verificación manual después de aplicar:
--   select * from public.producto_proveedor where id_producto = <X>;
--   select * from public.auditoria
--    where tabla = 'producto_proveedor' and id_registro = <X>
--    order by created_at desc;
-- =============================================================================

create or replace function public.actualizar_producto_con_proveedores(
  p_id_producto  integer,
  p_producto     jsonb,
  p_proveedores  jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario         uuid := auth.uid();
  v_producto        public.producto%rowtype;
  v_actuales        integer[];
  v_nuevos          integer[];
  v_anadidos        integer[];
  v_eliminados      integer[];
  v_comunes         integer[];
  v_item            jsonb;
  v_id              integer;
  v_precio          numeric;
  v_precio_anterior numeric;
  v_compras         integer;
begin
  -- ---------- 1) Autorización ----------
  if v_usuario is null then
    raise exception 'No hay sesión activa';
  end if;
  if not public.es_administrador() then
    raise exception 'Solo un administrador activo puede modificar productos';
  end if;

  -- ---------- 2) Validación de forma del payload ----------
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

  -- ---------- 3) Bloqueo del producto ----------
  select * into v_producto
    from public.producto
   where id_producto = p_id_producto
   for update;
  if not found then
    raise exception 'El producto no existe';
  end if;

  -- ---------- 4) Estado actual (con bloqueo de las filas) ----------
  -- PERFORM ... FOR UPDATE bloquea todas las filas del producto; el SELECT
  -- posterior con array_agg lee el snapshot ya bloqueado.
  perform 1
    from public.producto_proveedor
   where id_producto = p_id_producto
   for update;

  select coalesce(array_agg(id_proveedor order by id_proveedor), '{}'::integer[])
    into v_actuales
    from public.producto_proveedor
   where id_producto = p_id_producto;

  -- ---------- 5) Validación del payload de proveedores ----------
  -- Duplicados dentro del array
  if (select count(*) from jsonb_array_elements(coalesce(p_proveedores, '[]'::jsonb)))
     <> (select count(distinct (item->>'id_proveedor'))
           from jsonb_array_elements(coalesce(p_proveedores, '[]'::jsonb)) as item) then
    raise exception 'No se puede repetir el mismo proveedor en la lista';
  end if;

  -- Cada entrada debe ser válida (defensivo, ya viene validada por Zod)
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

  -- ---------- 6) Diff (arrays ordenados y sin duplicados) ----------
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

  -- ---------- 7) Reglas de negocio sobre eliminados ----------
  foreach v_id in array v_eliminados loop
    select count(*) into v_compras
      from public.detalle_entrada d
      join public.entrada e on e.id_entrada = d.id_entrada
     where d.id_producto = p_id_producto
       and e.id_proveedor = v_id
       and e.estado = 'registrada';

    if v_compras > 0 then
      raise exception
        'No se puede desasociar al proveedor % del producto: tiene % compra(s) registrada(s)',
        v_id, v_compras;
    end if;
  end loop;

  -- ---------- 8) Reglas de negocio sobre añadidos ----------
  foreach v_id in array v_anadidos loop
    if not exists (
      select 1 from public.proveedor
       where id_proveedor = v_id and estado = 'activo'
    ) then
      raise exception 'El proveedor % no existe o está inactivo', v_id;
    end if;
  end loop;

  -- ---------- 9) Update del producto ----------
  -- No se toca stock_actual (solo se modifica por compras/movimientos/ajustes).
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

  -- ---------- 10) Aplicar diff de proveedores ----------

  -- 10a) Eliminar pares quitados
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

  -- 10b) Insertar pares nuevos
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

  -- 10c) Actualizar precios de los pares que ya existían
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

comment on function public.actualizar_producto_con_proveedores(integer, jsonb, jsonb) is
  'Actualiza un producto y sus asociaciones de proveedores en una transacción, aplicando diff, validando estado del proveedor y compras registradas, y auditando cada cambio (UT-27).';

-- ---------- Permisos ----------
-- Solo administradores autenticados; la propia función revalida el rol.
revoke execute on function public.actualizar_producto_con_proveedores(integer, jsonb, jsonb) from public, anon;
grant  execute on function public.actualizar_producto_con_proveedores(integer, jsonb, jsonb) to authenticated;

-- Fuerza a PostgREST a reconocer la función inmediatamente
notify pgrst, 'reload schema';
