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
| `verificar_produccion.sql` | Diagnóstico de solo lectura: tablas, RLS, políticas y RPC. |
| `.gitignore` | Ignora artefactos generados por la CLI (`.branches/`, `.temp/`). |

## Migraciones incluidas

Las migraciones ya aplicadas conservan su nombre y contenido original para que
Supabase pueda compararlas con su historial remoto. Los cambios de UUID se
aplican después de esa historia como migraciones nuevas.

| Archivo | Qué hace |
|---|---|
| `20260924*` | Esquema inicial de categorías, productos y proveedores. |
| `20261003000000_categoria_nombre_unico.sql` | Evita categorías duplicadas. |
| `20261005000000_ampliar_esquema_inventario.sql` | Añade el esquema de inventario existente. |
| `20261005000001_triggers_updated_at.sql` | Mantiene `updated_at` al día. |
| `20261005000002_rpc_inventario.sql` | RPC de inventario con los IDs enteros originales. |
| `20261005000003_migrar_usuario_a_uuid.sql` | Enlaza perfiles con `auth.users` por email y migra IDs y referencias a UUID. Se detiene si algún email no tiene coincidencia. |
| `20261005000004_rpc_inventario_uuid.sql` | Actualiza las RPC para usar UUID. |
| `20261005000005_rls_politicas_uuid.sql` | Activa RLS y limita el acceso a administradores activos. |
| `20261010000000_crear_entradas_compra.sql` | Añade compras/entradas con cabecera, detalle, movimientos, auditoría, RLS y RPC transaccionales. |
| `20261011000000_permitir_precio_venta_cero.sql` | Permite crear desde una compra productos cuyo precio de venta todavía no ha sido definido. |
| `20261011000001_ampliar_datos_proveedor.sql` | Añade RUC y dirección al proveedor, con validación de 11 dígitos y unicidad del RUC. |
| `20261012000000_crear_ventas_salida.sql` | Añade ventas, detalle, salidas, validaciones SUNAT, reversas, anulación, auditoría y numeración diaria. |
| `20261023000000_sugerencias_compra.sql` | RPC de **solo lectura** `proveedores_con_sugerencias` y `sugerencias_compra` (UT-247). |
| `20261023000001_ventas_por_producto.sql` | RPC de **solo lectura** `ventas_por_producto` para el top del dashboard (UT-247). |

La migración `20261003000000_categoria_nombre_unico.sql` garantiza nombres
únicos ignorando mayúsculas y espacios exteriores. Desactiva duplicados
existentes conservando sus filas para no romper referencias de productos.

## Cómo aplicarlos

### Entorno local (con Docker)

```bash
# Levanta Postgres + Studio + Auth en local
supabase start

# Aplica migraciones y seed sobre una BD limpia
supabase db reset
```

### Entorno remoto (Supabase hosted)

```bash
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

## Migración de usuarios a UUID

La migración `20261005000003_migrar_usuario_a_uuid.sql` conserva los perfiles
y sus movimientos. Vincula cada perfil con `auth.users` por email y traduce
las referencias de movimientos, mermas y ajustes. Si algún perfil no tiene
una cuenta Auth con el mismo email, la migración se detiene sin cambiar la
base; corrige esa correspondencia antes de volver a ejecutarla. Haz un
respaldo de la base antes de aplicar cambios de esquema en un proyecto con
datos reales.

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

```sql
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

También puedes usar [`crear_perfil_admin_produccion.sql`](./crear_perfil_admin_produccion.sql)
después de crear la cuenta en Auth. El script solo enlaza el `auth.uid()` con
`public.usuario`; no contiene contraseñas y se detiene si el correo todavía no
existe en `auth.users`. Para revisar el estado sin modificar datos, ejecuta
[`verificar_produccion.sql`](./verificar_produccion.sql).

### Preparar producción antes de cambiar Vercel

1. Haz un respaldo del proyecto hosted de producción.
2. Desde este repositorio, enlaza la CLI al proyecto de producción y ejecuta
   `supabase db push`. Este comando aplica únicamente las migraciones pendientes
   de `supabase/migrations/`; no ejecuta `seed.sql`.
3. Ejecuta `verificar_produccion.sql` en el SQL Editor y confirma que las tablas,
   RLS, políticas y funciones aparecen como existentes.
4. Crea el usuario administrador en Auth y ejecuta
   `crear_perfil_admin_produccion.sql` con su correo y nombre reales.
5. En Vercel configura las variables de Producción con la URL y la publishable
   key de producción. Puedes mantener Preview apuntando a dev para probar antes
   de publicar.
6. Genera un nuevo despliegue y valida inicio de sesión, dashboard, productos y
   categorías antes de entregar el dominio público.

No uses `seed.sql` en producción: contiene datos de prueba y credenciales de
desarrollo.

## Flujo de compras e inventario

El alta de producto solo crea el artículo de catálogo y deja `stock_actual` en
cero. Para aumentar existencias se usa **Compras → Registrar compra**. La
operación solicita proveedor, documento, fecha y una o más líneas con cantidad
y precio unitario. El servidor recalcula subtotal y total, registra el detalle,
actualiza el stock, crea los movimientos y deja una fila de auditoría en una
sola transacción.

Cuando la compra tiene una serie (por ejemplo, `F001`), la RPC genera el número
correlativo de ocho dígitos por fecha, tipo y serie: comienza en `00000001` cada
día y conserva los números de fechas anteriores. El cliente no puede elegir ese
número ni provocar duplicados en operaciones concurrentes.

Las compras no se borran físicamente. Si una recepción se registró por error,
se anula mediante `anular_entrada`, que genera los movimientos inversos y
conserva el documento y su motivo. Esto mantiene la trazabilidad solicitada por
el curso.

## Sugerencias de compra (UT-247)

La HU "Generar compra sugerida según productos más vendidos" **no introduce
tablas nuevas**. Reutiliza el flujo de compras existente y añade tres funciones
de **solo lectura** para calcular qué reponer:

| Función | Devuelve |
|---|---|
| `proveedores_con_sugerencias(p_desde, p_hasta)` | Proveedores activos con al menos un producto bajo mínimo y ventas en el periodo. Ordenado por número de productos sugeridos desc. |
| `sugerencias_compra(p_desde, p_hasta, p_id_proveedor)` | Productos de **ese** proveedor con `stock_actual <= stock_minimo` y ventas en el periodo. Incluye `cantidad_vendida`, `cantidad_sugerida = GREATEST(mínimo - actual + vendida, 1)` y `precio_compra` de referencia. |
| `ventas_por_producto(p_desde, p_hasta, p_limite)` | Top N de productos por cantidad vendida en el periodo. Lo usa el card "Productos más vendidos" del dashboard. |

Las tres son `SECURITY INVOKER` y validan `es_administrador()`. Devuelven los
errores con `RAISE EXCEPTION` en español para que el cliente los muestre tal
cual (el endpoint los mapea a HTTP 400).

**La compra real se sigue registrando con la RPC existente `registrar_entrada`**
a través del endpoint `POST /api/entradas`, con `tipo_documento='otro'` (sin
serie ni número). La sugerencia queda como una compra normal en `/entradas`;
no hay una entidad paralela ni trazabilidad extra, por decisión de la HU.

Una consecuencia de diseño que conviene tener presente: como una `entrada`
tiene un único `id_proveedor`, **una compra sugerida = un proveedor**. Si dos
proveedores surten productos bajo mínimo, se generan dos compras independientes.
Es coherente con el modelo actual y no requiere cambios de esquema.

## Roles y RLS

Hoy solo existe el rol **`administrador`**. Las políticas asumen que
**cualquier usuario autenticado con perfil `activo` en `usuario` es admin**.

Cuando añadas roles nuevos:

1. Añade el valor al enum en una migración nueva:

```sql
alter type public.rol_usuario add value 'inventariado';
```

2. Crea una función helper:

```sql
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
