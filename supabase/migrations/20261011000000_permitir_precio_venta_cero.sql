-- Un producto recién creado desde una compra todavía no tiene precio de venta.
-- Se completa posteriormente desde el catálogo de productos.
do $$
declare
  restriccion record;
begin
  for restriccion in
    select conname
      from pg_constraint
     where conrelid = 'public.producto'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%precio_venta%'
  loop
    execute format('alter table public.producto drop constraint %I', restriccion.conname);
  end loop;
end
$$;

alter table public.producto
  add constraint producto_precio_venta_no_negativo check (precio_venta >= 0);
