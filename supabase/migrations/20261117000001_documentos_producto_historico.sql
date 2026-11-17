-- UT-356
-- Conserva la descripción del producto tal como existía al emitir una compra
-- o una venta. Los documentos históricos ya no dependen del catálogo actual.

alter table public.detalle_entrada
  add column if not exists producto_nombre varchar(150),
  add column if not exists producto_marca varchar(80),
  add column if not exists producto_capacidad varchar(20);

alter table public.detalle_venta
  add column if not exists producto_nombre varchar(150),
  add column if not exists producto_marca varchar(80),
  add column if not exists producto_capacidad varchar(20);

update public.detalle_entrada d
   set producto_nombre = p.nombre,
       producto_marca = p.marca,
       producto_capacidad = p.capacidad
  from public.producto p
 where p.id_producto = d.id_producto
   and (d.producto_nombre is null
     or d.producto_marca is null
     or d.producto_capacidad is null);

update public.detalle_venta d
   set producto_nombre = p.nombre,
       producto_marca = p.marca,
       producto_capacidad = p.capacidad
  from public.producto p
 where p.id_producto = d.id_producto
   and (d.producto_nombre is null
     or d.producto_marca is null
     or d.producto_capacidad is null);

alter table public.detalle_entrada
  alter column producto_nombre set not null,
  alter column producto_marca set not null,
  alter column producto_capacidad set not null;

alter table public.detalle_venta
  alter column producto_nombre set not null,
  alter column producto_marca set not null,
  alter column producto_capacidad set not null;

create or replace function public.capturar_producto_historico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_producto public.producto%rowtype;
begin
  select * into v_producto
    from public.producto
   where id_producto = new.id_producto;

  if not found then
    raise exception 'El producto % no existe', new.id_producto;
  end if;

  new.producto_nombre := coalesce(new.producto_nombre, v_producto.nombre);
  new.producto_marca := coalesce(new.producto_marca, v_producto.marca);
  new.producto_capacidad := coalesce(new.producto_capacidad, v_producto.capacidad);
  return new;
end;
$$;

drop trigger if exists detalle_entrada_producto_historico on public.detalle_entrada;
create trigger detalle_entrada_producto_historico
before insert on public.detalle_entrada
for each row execute function public.capturar_producto_historico();

drop trigger if exists detalle_venta_producto_historico on public.detalle_venta;
create trigger detalle_venta_producto_historico
before insert on public.detalle_venta
for each row execute function public.capturar_producto_historico();

create or replace function public.proteger_producto_historico()
returns trigger
language plpgsql
as $$
begin
  if new.producto_nombre is distinct from old.producto_nombre
     or new.producto_marca is distinct from old.producto_marca
     or new.producto_capacidad is distinct from old.producto_capacidad then
    raise exception 'La descripción histórica del producto no se puede modificar';
  end if;
  return new;
end;
$$;

drop trigger if exists detalle_entrada_proteger_producto_historico on public.detalle_entrada;
create trigger detalle_entrada_proteger_producto_historico
before update on public.detalle_entrada
for each row execute function public.proteger_producto_historico();

drop trigger if exists detalle_venta_proteger_producto_historico on public.detalle_venta;
create trigger detalle_venta_proteger_producto_historico
before update on public.detalle_venta
for each row execute function public.proteger_producto_historico();

notify pgrst, 'reload schema';
