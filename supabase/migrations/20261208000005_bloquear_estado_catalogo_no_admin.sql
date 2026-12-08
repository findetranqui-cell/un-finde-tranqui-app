-- =============================================================================
-- Hardening (opcional recomendado) · Candado a nivel de fila para el estado
--
-- RLS no distingue columnas: un UPDATE directo (PostgREST/SQL) podría cambiar
-- `estado` de producto/categoria/proveedor aunque las RPC ya lo restringen.
-- Este trigger BEFORE UPDATE rechaza cambios de estado cuando el solicitante
-- tiene sesión (auth.uid() no null) y no es administrador.
--
-- Se permite auth.uid() is null a propósito: migraciones, seed y cliente de
-- servicio (backend confiable) no llevan JWT de usuario y deben poder operar.
-- Las RPC SECURITY DEFINER de admin (cambiar_estado_*, depurar_*) conservan
-- auth.uid() del JWT y pasan el check es_administrador().
--
-- Efecto colateral deseado: cierra también el bypass del PUT de proveedor
-- (actualizarProveedor aún envía `estado` hasta el hardening TS de Fase 3).
-- =============================================================================

create or replace function public.bloquear_estado_catalogo_no_admin()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.es_administrador()
     and new.estado is distinct from old.estado then
    raise exception 'Solo un administrador puede cambiar el estado de %', tg_table_name;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['producto', 'categoria', 'proveedor'] loop
    execute format('drop trigger if exists %s_estado_solo_admin on public.%I', t, t);
    execute format(
      'create trigger %s_estado_solo_admin
       before update on public.%I
       for each row execute function public.bloquear_estado_catalogo_no_admin()',
      t, t
    );
  end loop;
end $$;

notify pgrst, 'reload schema';