-- =============================================================================
-- Actualización incremental con trigger genérico para actualizar updated_at en cada UPDATE.
--
-- Evita que el código de la app tenga que setear updated_at a mano y garantiza
-- consistencia incluso en operaciones hechas desde el SQL Editor.
-- =============================================================================

create or replace function public.tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.tocar_updated_at() is
  'Asigna now() a new.updated_at antes de cada UPDATE.';

-- Aplicar el trigger a todas las tablas con columna updated_at
do $$
declare
  t text;
begin
  foreach t in array array[
    'usuario',
    'categoria',
    'producto',
    'proveedor',
    'producto_proveedor'
  ] loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format(
      'create trigger %I_updated_at
         before update on public.%I
         for each row execute function public.tocar_updated_at()',
      t, t
    );
  end loop;
end $$;
