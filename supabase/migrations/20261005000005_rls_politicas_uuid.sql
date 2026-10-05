-- =============================================================================
-- Row Level Security — Un Finde Tranqui
--
-- Estado actual: solo existe el rol 'administrador'. Las políticas otorgan
-- acceso completo a cualquier usuario autenticado que tenga perfil activo
-- en public.usuario.
--
-- Cómo extender cuando se añadan más roles:
--   1) Añadir el valor al enum:
--        alter type public.rol_usuario add value 'inventariado';
--   2) Crear helpers específicos (es_inventariado(), etc.).
--   3) Reemplazar la política "solo_administradores" en las tablas que lo
--      requieran por políticas por rol (insert/update/delete diferenciados).
-- =============================================================================

-- Helper: ¿el usuario actual es administrador activo?
--   * SECURITY DEFINER → corre como el dueño (postgres, con BYPASSRLS),
--     así puede leer public.usuario sin activar recursión en la propia RLS.
--   * SET search_path → evita inyección de esquemas.
create or replace function public.es_administrador()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.usuario
    where id_usuario = auth.uid()
      and rol = 'administrador'
      and estado = 'activo'
  );
$$;

comment on function public.es_administrador() is
  'True si el usuario logueado es administrador activo.';

grant execute on function public.es_administrador() to authenticated;

-- ---------- Habilitar RLS + política única ----------
-- Se recorre la lista de tablas y se aplica la misma política: un admin
-- puede hacer todo. Al añadir roles nuevos, sustituir la política en las
-- tablas que necesiten reglas específicas.

do $$
declare
  t text;
begin
  foreach t in array array[
    'usuario',
    'categoria',
    'producto',
    'proveedor',
    'producto_proveedor',
    'movimiento_inventario',
    'merma',
    'ajuste_inventario',
    'alerta_stock'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "autenticados_todo" on public.%I', t);
    execute format('drop policy if exists "solo_administradores" on public.%I', t);
    execute format(
      'create policy "solo_administradores" on public.%I
         for all
         to authenticated
         using (public.es_administrador())
         with check (public.es_administrador())',
      t
    );
  end loop;
end $$;
