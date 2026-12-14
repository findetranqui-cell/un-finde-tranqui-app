-- Producto activo que aparece explícitamente en el guion de presentación.

do $$
declare
  v_categoria integer;
  v_producto integer;
  v_proveedor integer;
begin
  select c.id_categoria into v_categoria
    from public.categoria c
   where c.nombre = 'Vino' and c.estado::text = 'activo'
   order by c.id_categoria
   limit 1;

  if v_categoria is null then
    select c.id_categoria into v_categoria
      from public.categoria c
     where c.estado::text = 'activo'
     order by c.id_categoria
     limit 1;
  end if;

  insert into public.producto
    (id_categoria, nombre, marca, capacidad, anada,
     stock_actual, stock_minimo, precio_venta, estado)
  select v_categoria, 'Cabernet Sauvignon Reserva', 'Viña Santa Rosa',
         '750 ml', 2024, 3, 10, 49.90, 'activo'::public.estado_general
   where v_categoria is not null
     and not exists (
       select 1 from public.producto p
        where p.nombre = 'Cabernet Sauvignon Reserva'
     )
  returning id_producto into v_producto;

  if v_producto is null then
    select p.id_producto into v_producto
      from public.producto p
     where p.nombre = 'Cabernet Sauvignon Reserva'
     limit 1;
  end if;

  select p.id_proveedor into v_proveedor
    from public.proveedor p
   where p.nombre = 'Bodega Santa Rosa S.A.C.'
     and p.estado::text = 'activo'
   limit 1;

  if v_proveedor is null then
    select p.id_proveedor into v_proveedor
      from public.proveedor p
     where p.estado::text = 'activo'
     order by p.id_proveedor
     limit 1;
  end if;

  if v_producto is not null and v_proveedor is not null then
    insert into public.producto_proveedor
      (id_producto, id_proveedor, precio_compra, fecha_actualizacion)
    values (v_producto, v_proveedor, 31.50, current_date)
    on conflict (id_producto, id_proveedor) do nothing;

    perform public.sincronizar_alerta_stock(v_producto);
  end if;
end;
$$;

notify pgrst, 'reload schema';
