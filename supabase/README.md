# `supabase/` — Base de datos de Un Finde Tranqui

Carpeta de trabajo con la CLI de Supabase. **Las migraciones son la única
fuente de verdad del esquema**: todo lo que necesita la base está aquí, no
en scripts manuales sueltos.

## Contenido

| Archivo | Qué es |
|---|---|
| `config.toml` | Configuración de Supabase CLI (puertos, auth, storage...). |
| `migrations/` | Migraciones versionadas. Se aplican **en orden** una sola vez. |
| `seed.sql` | Datos iniciales de desarrollo: categorías base + admin local. |
| `revisar_esquema.sql` | Utilidad manual para inspeccionar el estado real de la BD. |
| `.gitignore` | Ignora artefactos generados por la CLI (`.branches/`, `.temp/`). |

## Migraciones incluidas

| Archivo | Qué hace |
|---|---|
| `20261002000000_esquema_inicial.sql` | Enums y las 9 tablas del modelo + índices. |
| `20261002000001_triggers_updated_at.sql` | Trigger genérico `tocar_updated_at()` + triggers por tabla. |
| `20261002000002_rpc_inventario.sql` | Helpers y RPCs transaccionales (`registrar_movimiento`, `registrar_merma`, `registrar_ajuste`). |
| `20261002000003_rls_politicas.sql` | Políticas RLS y helper `es_administrador()`. |
| `20261003000000_categoria_nombre_unico.sql` | Índice único case-insensitive sobre `categoria.nombre` (UT-75). |

### Detalle de `20261003000000_categoria_nombre_unico.sql`

Añade la garantía de unicidad del nombre de categoría que pide UT-75.
Se apoya en un índice único sobre `lower(trim(nombre))`, de modo que
`'Vino'`, `'vino'`, `'VINO'` y `' Vino '` se consideran el mismo valor.

Antes de crear el índice, la migración **desactiva duplicados preexistentes**
(conserva la fila de menor `id_categoria` y marca las demás como `inactivo`):

- No borra filas para no romper referencias desde `producto.id_categoria`,
  que no tiene `on delete cascade`.

La migración es idempotente (`create unique index if not exists`), así que
se puede reaplicar sin efectos secundarios.

> **Nota**: Como alternativa es abortar cuando detecte duplicados y forzar limpieza manual
> en el SQL Editor antes de volver a ejecutarla. La versión actual opta por
> la vía automática porque la desactivación no pierde información y respeta
> las referencias existentes.

## Cómo aplicarlos

### Entorno local (con Docker)

```bash
# Levanta Postgres + Studio + Auth en local
supabase start

# Aplica migraciones y seed sobre una BD limpia
supabase db reset
```

### Entorno remoto (Supabase hosted)

```
# Vincula el proyecto (una sola vez)
supabase link --project-ref <tu-project-ref>

# Empuja todas las migraciones pendientes
supabase db push

# (Opcional) Genera los tipos TypeScript a partir del esquema real
supabase gen types typescript --linked > src/lib/database.types.ts
```

> **Importante**: `supabase db push` **no ejecuta `seed.sql`**. El seed es
> exclusivo de desarrollo local. En producción, el primer admin se crea
> manualmente (ver más abajo).

## Transición desde la estructura anterior

Este conjunto **reemplaza** los archivos antiguos:

- ❌ `crear_tablas_faltantes.sql`
- ❌ `rls_basico.sql`
- ❌ `rpc_inventario.sql`
- ❌ Migraciones antiguas (`20260924*`)


### Si ya aplicaste las migraciones viejas a una BD con datos

1. Saca un respaldo: `pg_dump` o exporta cada tabla desde Table Editor.
2. Ejecuta `supabase db reset` (borra y recrea todo desde cero).
3. Reimporta los datos. Ojo: `usuario.id_usuario` ahora es `uuid`
(referencia a `auth.users`), habrá que transformar los IDs al importar.

### Si empiezas desde cero

No hay nada que borrar: `supabase db reset` aplica todo limpio.

## Usuarios y autenticación

### Admin de desarrollo (automático con `db reset`)

El archivo `seed.sql` crea un administrador listo para usar en local:

| Campo | Valor |
|---|---|
| Email | `admin@unfindetranqui.pe` |
| Contraseña | `admin123` |
| Rol | `administrador` |
| Estado | `activo` |

Puedes iniciar sesión en `http://localhost:3000/login` con esas credenciales
justo después de `supabase db reset`, sin ningún paso manual.

Para cambiar el email, la contraseña o el nombre, edita las variables
`v_email`, `v_password` y `v_nombre` al inicio del bloque `do $$` en
`seed.sql` y vuelve a ejecutar `supabase db reset`.

> ⚠️ Estas credenciales son **públicas y solo para desarrollo**. Nunca las
> uses en un proyecto hosted ni las dejes en un entorno accesible desde
> Internet.

### Por qué el seed inserta en tres tablas

Supabase Auth (GoTrue) no se conforma con una sola tabla:

1. **`auth.users`** — la cuenta y la contraseña hasheada con bcrypt
(`crypt(pass, gen_salt('bf'))`). La extensión `pgcrypto` ya viene
habilitada en el esquema `extensions` del stack local.
2. **`auth.identities`** — la identidad del proveedor `email`. Sin esta fila,
el login devuelve `Invalid login credentials` aunque la contraseña sea
correcta.
3. **`public.usuario`** — el perfil del dominio. Aquí viven `rol`, `estado` y
`nombre`, y es lo que leen las políticas RLS a través de
`es_administrador()`.

### Admin en producción (manual, una sola vez)

En el proyecto hosted, `seed.sql` **no se ejecuta**. El primer admin se crea
manualmente:

1. Abre **Studio** del proyecto hosted → **Authentication → Users**.
2. **Add user → Create new user**. Rellena email y contraseña y marca
*Auto Confirm User*.
3. Copia el **UUID** del usuario recién creado.
4. En **SQL Editor**, inserta su perfil en `public.usuario`:

```
insert into public.usuario (id_usuario, nombre, email, rol, estado)
values (
  '<uuid-de-auth.users>',
  'Nombre del administrador',
  'correo@dominio',
  'administrador',
  'activo'
);
```

A partir de ahí ese usuario ya puede entrar a la app y gestionar todo.

### Añadir más usuarios (cualquier entorno)

Por ahora todos los usuarios se crean igual: primero la cuenta en **Auth →
Users**, luego la fila correspondiente en `public.usuario`. Mientras exista
un solo rol (`administrador`), todos los usuarios activos tienen permisos
completos. Cuando añadas roles nuevos, solo cambia el valor de `rol` al
insertar el perfil.

Ese patrón es el mismo que usa el seed internamente, pero desde la API
oficial de Supabase en lugar de SQL directo. Es más seguro que manipular
`auth.users` a mano porque GoTrue gestiona hashing, metadatos y eventos.

## Roles y RLS

Hoy solo existe el rol **`administrador`**. Las políticas asumen que
**cualquier usuario autenticado con perfil `activo` en `usuario` es admin**.

Cuando se añada roles nuevos:

1. Añade el valor al enum en una migración nueva:

```
alter type public.rol_usuario add value 'inventariado';
```

2. Crea una función helper:

```
create or replace function public.es_inventariado()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.usuario
                 where id_usuario = auth.uid() and rol = 'inventariado' and estado = 'activo');
$$;
```

3. Sustituye la política `solo_administradores` de las tablas que correspondan
por políticas específicas por rol (ej. `insert` para inventariados en
`movimiento_inventario`, pero `delete` solo para administradores).

## Cambios necesarios en el código TypeScript

Este esquema cambia `usuario.id_usuario` de `integer` a `uuid` (referencia
1:1 con `auth.users`). Hay que actualizar:

- `src/lib/types.ts`
- `Usuario.id_usuario: number` → `string`
- `MovimientoInventario.id_usuario: number` → `string`
- `Merma.id_usuario: number` → `string`
- `AjusteInventario.id_usuario: number` → `string`
- `src/lib/data.ts`
- `UsuarioActual.id_usuario: number | null` → `string | null`

El resto del código (RPCs, políticas) se adapta solo.