-- =============================================================================
-- UT-75: índice único case-insensitive sobre categoria.nombre
--
-- Garantiza a nivel de base de datos que no puedan coexistir dos categorías
-- con el mismo nombre (ignorando mayúsculas y espacios exteriores). Es la
-- garantía última frente a condiciones de carrera o inserciones hechas desde
-- el SQL Editor: la comprobación previa en el endpoint (nombreDisponible)
-- da un mensaje amable al usuario, pero no basta por sí sola.
--
-- El índice se construye sobre lower(trim(nombre)) para que:
--   'Vino', 'vino', 'VINO' y ' Vino ' se consideren el mismo valor.
--
-- Antes de crear el índice se normalizan posibles duplicados preexistentes:
-- se conserva la fila más antigua (menor id_categoria) y se desactivan las
-- demás, en lugar de borrarlas, para no romper referencias desde `producto`.
-- =============================================================================

-- 1) Desactivar duplicados preexistentes, conservando el de menor id.
with duplicados as (
  select
    id_categoria,
    row_number() over (
      partition by lower(trim(nombre))
      order by id_categoria
    ) as rn
  from public.categoria
)
update public.categoria c
   set estado = 'inactivo',
       updated_at = now()
  from duplicados d
 where c.id_categoria = d.id_categoria
   and d.rn > 1;

-- 2) Índice único case-insensitive.
create unique index if not exists categoria_nombre_unico
  on public.categoria (lower(trim(nombre)));

comment on index public.categoria_nombre_unico is
  'Evita categorías con el mismo nombre (sin distinguir mayúsculas ni espacios).';
