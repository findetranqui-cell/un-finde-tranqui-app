-- =============================================================================
-- Ajuste de roles · El almacenero NO puede crear proveedores
--
-- Sustituye la política única `proveedor_almacen_todo` (20261203000001) por
-- políticas por comando:
--   SELECT / UPDATE → puede_gestionar_almacen()  (almacenero sigue viendo y editando)
--   INSERT / DELETE → es_administrador()          (crear queda solo para admins)
--
-- El endpoint POST /api/proveedores usa el cliente de sesión (respeta RLS),
-- así que esta política es una segunda barrera además del permiso TS
-- `proveedores:crear` (Fase 3). Las RPC SECURITY DEFINER que leen proveedor
-- (p. ej. registrar_entrada, actualizar_producto_con_proveedores) no se ven
-- afectadas: corren como el dueño de la función.
--
-- DELETE físico no se usa desde la app (405); se restringe por consistencia.
-- =============================================================================

drop policy if exists "solo_administradores"      on public.proveedor;
drop policy if exists "proveedor_almacen_todo"    on public.proveedor;
drop policy if exists "proveedor_almacen_select"  on public.proveedor;
drop policy if exists "proveedor_almacen_update"  on public.proveedor;
drop policy if exists "proveedor_admin_insert"    on public.proveedor;
drop policy if exists "proveedor_admin_delete"    on public.proveedor;

create policy "proveedor_almacen_select" on public.proveedor
  for select to authenticated
  using (public.puede_gestionar_almacen());

create policy "proveedor_almacen_update" on public.proveedor
  for update to authenticated
  using (public.puede_gestionar_almacen())
  with check (public.puede_gestionar_almacen());

create policy "proveedor_admin_insert" on public.proveedor
  for insert to authenticated
  with check (public.es_administrador());

create policy "proveedor_admin_delete" on public.proveedor
  for delete to authenticated
  using (public.es_administrador());

notify pgrst, 'reload schema';