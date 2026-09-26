-- =============================================================================
-- Seguridad básica (Row Level Security) — ejecutar ANTES de publicar el sistema.
--
-- Hoy las tablas están "UNRESTRICTED": cualquiera con la URL y la llave pública
-- puede leer y modificar todo. Con esto, solo los usuarios que iniciaron sesión
-- pueden leer y escribir. (Los permisos por rol se afinan después.)
--
-- Ojo: si algún compañero usa la BD sin iniciar sesión, dejará de ver datos.
-- Coordinarlo con el equipo antes de correrlo.
-- =============================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'categoria','producto','usuario','proveedor','producto_proveedor',
    'movimiento_inventario','merma','ajuste_inventario','alerta_stock'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "autenticados_todo" on public.%I', t);
    execute format(
      'create policy "autenticados_todo" on public.%I for all to authenticated using (true) with check (true)', t
    );
  end loop;
end $$;
