-- =============================================================================
-- UT-3 a UT-6 · Trazabilidad en auditoría para registros con UUID (usuario)
--
-- La tabla `public.auditoria` nació con `id_registro integer not null` para
-- entidades con clave primaria entera (producto, categoria, proveedor,
-- entrada, venta, documento_ajuste, merma_documento). Como `public.usuario`
-- usa UUID (`auth.users.id`), esta migración habilita `id_registro_uuid`
-- manteniendo compatibilidad total con los registros históricos existentes.
--
-- También refuerza las restricciones de dominio sobre `public.usuario`:
--   * `usuario_estado_valido`: los usuarios solo operan como 'activo' o
--     'inactivo' (excluye 'fuera_de_uso', reservado a depuración de catálogo).
--   * `usuario_email_unico`: unicidad case-insensitive sobre `lower(trim(email))`.
-- =============================================================================

-- 1) Permitir referenciar entidades con UUID en public.auditoria
alter table public.auditoria
  alter column id_registro drop not null;

alter table public.auditoria
  add column if not exists id_registro_uuid uuid;

alter table public.auditoria
  drop constraint if exists auditoria_registro_identificado;

alter table public.auditoria
  add constraint auditoria_registro_identificado check (
    (id_registro is not null and id_registro_uuid is null)
    or (id_registro is null and id_registro_uuid is not null)
  );

create index if not exists auditoria_registro_uuid_idx
  on public.auditoria (tabla, id_registro_uuid, created_at desc)
  where id_registro_uuid is not null;

comment on column public.auditoria.id_registro is
  'Identificador entero del registro auditado. NULL cuando la entidad auditada usa UUID (ver id_registro_uuid).';

comment on column public.auditoria.id_registro_uuid is
  'Identificador UUID del registro auditado (por ejemplo, public.usuario). Mutuamente excluyente con id_registro.';

-- 2) Reforzar integridad en public.usuario
alter table public.usuario
  drop constraint if exists usuario_estado_valido;

alter table public.usuario
  add constraint usuario_estado_valido check (
    estado::text in ('activo', 'inactivo')
  );

create unique index if not exists usuario_email_unico
  on public.usuario (lower(trim(email)));

comment on index public.usuario_email_unico is
  'Evita perfiles duplicados con el mismo correo ignorando mayúsculas y espacios.';

-- 3) Recargar caché de esquema de PostgREST
notify pgrst, 'reload schema';