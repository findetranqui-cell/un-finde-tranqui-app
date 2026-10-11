-- Amplía la ficha del proveedor para compras y documentos.
-- Los datos bancarios se mantienen fuera de este modelo y se añadirán en otra migración.

alter table public.proveedor
  add column if not exists ruc varchar(11),
  add column if not exists direccion varchar(255);

alter table public.proveedor
  drop constraint if exists proveedor_ruc_formato;

alter table public.proveedor
  add constraint proveedor_ruc_formato
  check (ruc is null or ruc ~ '^[0-9]{11}$');

create unique index if not exists proveedor_ruc_unico
  on public.proveedor (ruc)
  where ruc is not null;

comment on column public.proveedor.ruc is 'RUC del proveedor; opcional, pero si se registra debe tener 11 dígitos.';
comment on column public.proveedor.direccion is 'Dirección fiscal o comercial del proveedor.';
