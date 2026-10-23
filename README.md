# Un Finde Tranqui — Aplicación web

Base de la aplicación web para gestionar el inventario de la licorería **Un Finde Tranqui**.

## Tecnologías

- Next.js 16 (App Router)
- React 19 y TypeScript
- Tailwind CSS v4
- Supabase / PostgreSQL (+ Supabase Auth)
- React Hook Form + Zod, Recharts, Sonner, Lucide Icons
- Vitest (pruebas)

## Inicio local

1. Copia `.env.example` como `.env.local`.
2. Completa las variables con los datos del proyecto Supabase (ver más abajo).
3. Ejecuta:

```bash
pnpm install
pnpm dev
```

La aplicación estará disponible en `http://localhost:3000`.
Sin `.env.local` la app funciona con **datos de prueba** (no guarda nada).

## Estructura

```
src/app/(sistema)/    Pantallas con barra de navegación (route group, no aparece en la URL)
src/app/login/        Acceso al sistema (Supabase Auth)
src/app/api/          Endpoints del backend (productos, categorías, compras, sugerencias)
src/app/actions/      Server Actions (movimientos, mermas, ajustes, cerrar sesión)
src/components/       Componentes reutilizables (ui/, productos/, inventario/, compras-sugeridas/...)
src/lib/supabase/     Clientes de Supabase (navegador, servidor, admin, backend)
src/lib/              data.ts (lecturas), productos.ts / categorias.ts / compras-sugeridas.ts
                      (lógica de endpoints), validations.ts (Zod), resultado.ts (contrato)
src/proxy.ts          Refresca la sesión y manda a /login a quien no inició sesión
supabase/             Migraciones, seed y configuración de la CLI (ver supabase/README.md)
tests/                Pruebas con Vitest
```

## Base de datos

El esquema, las funciones RPC y las políticas RLS viven en **`supabase/migrations/`**.
Esa carpeta es la única fuente de verdad: no hay scripts SQL sueltos fuera de ahí.

| Migración | Qué hace |
|---|---|
| `20260924*` | Esquema inicial de categorías, productos y proveedores. |
| `20261003000000_categoria_nombre_unico.sql` | Índice único case-insensitive sobre `categoria.nombre`. |
| `20261005000000_ampliar_esquema_inventario.sql` | Inventario: usuario, movimiento, merma, ajuste, alerta. |
| `20261005000001_triggers_updated_at.sql` | Trigger genérico `updated_at`. |
| `20261005000002_rpc_inventario.sql` | RPC transaccionales iniciales (IDs enteros). |
| `20261005000003_migrar_usuario_a_uuid.sql` | Enlaza perfiles con `auth.users` por email. |
| `20261005000004_rpc_inventario_uuid.sql` | Recrea las RPC con UUID. |
| `20261005000005_rls_politicas_uuid.sql` | RLS y helper `es_administrador()`. |
| `20261010000000_crear_entradas_compra.sql` | Compras/entradas con detalle, auditoría y RPC. |
| `20261011000000_permitir_precio_venta_cero.sql` | Precio de venta ≥ 0 para altas desde compra. |
| `20261011000001_ampliar_datos_proveedor.sql` | RUC y dirección del proveedor. |
| `20261012000000_crear_ventas_salida.sql` | Ventas con stock, SUNAT, edición, anulación y auditoría. |
| `20261023000000_sugerencias_compra.sql` | RPC de lectura para sugerencias de compra (UT-247). |
| `20261023000001_ventas_por_producto.sql` | RPC de lectura para el top de más vendidos (UT-247). |

Ver **`supabase/README.md`** para el detalle de cada archivo, cómo aplicarlas, cómo crear usuarios y cómo extender los roles.

### Aplicar migraciones

Local (con Docker):

```bash
supabase start
supabase db reset    # aplica migraciones + seed
```

Remoto (proyecto hosted):

```bash
supabase link --project-ref <tu-project-ref>
supabase db push     # ojo: NO ejecuta seed.sql
```

### Admin de desarrollo

El seed local (`supabase/seed.sql`) crea automáticamente un administrador:

| Email | Contraseña |
|---|---|
| `admin@unfindetranqui.pe` | `admin123` |

> ⚠️ Solo para desarrollo. En producción, el primer admin se crea manualmente (ver `supabase/README.md`, sección "Usuarios y autenticación").

## Conexión con Supabase

Sin `.env.local` la app usa datos de prueba. Para usar la base real:

1. Copiar `.env.example` como `.env.local` y completar la URL y la Publishable key
(Supabase > Project Settings > API Keys). **No subir `.env.local` a GitHub.**
2. Aplicar las migraciones (`supabase db reset` en local o `supabase db push` en remoto).
3. Iniciar sesión con el admin del seed (local) o crear uno manualmente (producción).
4. Reiniciar `pnpm dev`. Ahora todas las pantallas piden login.

Si una tabla o columna se llama distinto en la BD, el error aparece en pantalla y
se corrige en `src/lib/data.ts`. Para inspeccionar el esquema real:
`supabase/revisar_esquema.sql`.

## Endpoints

| Método | Ruta | Qué hace | HU |
|---|---|---|---|
| GET | `/api/categorias` | Lista categorías (`?estado=activo` filtra) | UT-65 |
| POST | `/api/categorias` | Registra categoría. 201 OK, 400 inválido, 401 sin sesión, 409 nombre duplicado | UT-74 |
| GET | `/api/productos` | Lista paginada (`pagina`, `limite`, `busqueda`, `id_categoria`, `estado`) | UT-57 |
| POST | `/api/productos` | Registra producto con proveedores. 201 OK, 400 inválido, 401 sin sesión | UT-54 |
| GET | `/api/productos/:id` | Detalle con proveedores | UT-58 |
| PUT | `/api/productos/:id` | Modifica producto (el stock no cambia aquí) | UT-68 |
| PATCH | `/api/productos/:id/estado` | Cambia solo el estado (activo/inactivo) | UT-71 |
| GET | `/api/entradas` | Historial de compras documentadas | Inventario |
| POST | `/api/entradas` | Registra compra, detalle y actualización transaccional de stock | Inventario |
| GET | `/api/entradas/:id` | Consulta una compra y sus líneas | Inventario |
| POST | `/api/entradas/:id` | Anula la compra y revierte stock sin borrar historia | Inventario |
| GET | `/api/ventas` | Historial filtrable de ventas activas y anuladas | Inventario |
| POST | `/api/ventas` | Registra una venta, calcula impuestos y descuenta stock | Inventario |
| GET | `/api/ventas/:id` | Consulta el detalle y la trazabilidad de una venta | Inventario |
| PUT | `/api/ventas/:id` | Edita una venta mediante reversa y nueva versión | Inventario |
| PATCH | `/api/ventas/:id` | Anula una venta y devuelve sus productos al stock | Inventario |
| GET | `/api/compras-sugeridas/sugerencias` | Sin `id_proveedor` → proveedores con productos bajo mínimo y ventas en el periodo. Con `id_proveedor` → productos sugeridos de ese proveedor. | UT-247 |
| GET | `/api/dashboard/productos-mas-vendidos` | Top N de productos por cantidad vendida en un periodo, con stock y mínimo | UT-247 |

Los **movimientos, mermas y ajustes no tienen endpoint REST**: van por Server Actions
(`src/app/actions/inventario.ts`), que llaman a las RPC transaccionales de PostgreSQL
para registrar y actualizar stock en una sola transacción.

### Convenciones de la API

- **Cuerpos:** JSON. Un body no parseable devuelve 400 con `{ error: "El cuerpo debe ser JSON" }`.
- **Errores de validación:** 400 con `{ error, detalles: [{ campo, mensaje }] }`. Zod produce la lista.
- **Sesión requerida:** los POST/PUT/PATCH devuelven 401 con `{ error: "Debes iniciar sesión" }` si no hay sesión.
- **Éxito:** `{ data, mensaje }` con el código 201 (creación) o 200 (actualización).
- Los mensajes de error que devuelve el backend son **de dominio** (aptos para mostrar en el toast del formulario). Los detalles técnicos quedan en el log del servidor.
- Los endpoints de **solo lectura** nuevos (`/api/compras-sugeridas/sugerencias` y `/api/dashboard/productos-mas-vendidos`) devuelven `{ data }` sin `mensaje` y mapean los `RAISE EXCEPTION` de PostgreSQL (código `P0001`) a HTTP 400 con el mensaje tal cual, porque están redactados para el usuario final.

### Verificación manual

1. `pnpm dev` e inicia sesión.
2. Ve a **Productos → Nuevo producto**, completa el catálogo y guarda. El stock queda en cero.
3. Ve a **Compras → Registrar compra**, selecciona proveedor, documento, productos,
   cantidades y costos. Al confirmar, el stock aumenta y aparece el movimiento asociado.
   Si ingresas una serie (por ejemplo, `F001`), el número se genera en el servidor con
   ocho dígitos y se reinicia en `00000001` para cada nueva fecha.
4. En Supabase Dev, consulta `entrada`, `detalle_entrada`, `movimiento_inventario`
   y `auditoria` para comprobar la trazabilidad.
5. Prueba datos inválidos (precio 0, cantidades decimales, documento incompleto): el formulario
y el endpoint deben rechazarlos.
6. **UT-247 · Compra sugerida** — verifica el circuito completo:
   - Genera ventas suficientes para dejar algún producto en o bajo el mínimo.
   - Entra a `/dashboard`: el card **"Productos más vendidos"** muestra el top 10 con
     la pill de stock (`Crítico` / `Stock bajo` / `Disponible`) y el mismo rango de fechas
     que vas a usar en el generador.
   - Haz clic en **"Generar compra sugerida"**: se abre `/compras-sugeridas/nueva`
     con el rango prellenado.
   - Elige un proveedor: solo aparecen productos de ese proveedor con
     `stock_actual <= stock_minimo` y con ventas en el periodo, ordenados por
     cantidad vendida. Todo viene marcado con `cantidad_sugerida` y el precio de
     compra de referencia; ajusta lo que necesites.
   - Confirma: se crea una **entrada normal** (`tipo_documento='otro'`, sin serie ni número),
     el stock sube y se registran los movimientos. La compra aparece en `/entradas`
     como cualquier otra; no lleva marca de "sugerida" (decisión de la HU).
   - Repite con otro proveedor: cada compra es independiente porque **una compra = un proveedor**.

## Pantallas incluidas

| Ruta | Pantalla | HU |
|---|---|---|
| `/login` | Acceso al sistema | UT-8 |
| `/dashboard` | 4 KPIs, top 10 más vendidos (con acceso al generador), gráfico 14 días, tabla de reposición | UT-36, UT-38, UT-39, UT-41, UT-247 |
| `/productos` | Listado con búsqueda, filtros, orden, paginación y exportar CSV | UT-15, UT-18, UT-57 |
| `/productos/nuevo` | Registro de producto (3 bloques + proveedores) | UT-14, UT-19, UT-27, UT-28 |
| `/productos/[id]/editar` | Edición de producto | UT-16, UT-17 |
| `/entradas` | Historial de compras y entradas | Inventario |
| `/entradas/nueva` | Compra con proveedor, documento y detalle de productos | Inventario |
| `/entradas/:id` | Detalle, auditoría visible y anulación con reversión | Inventario |
| `/compras-sugeridas` | Redirect estable a `/compras-sugeridas/nueva` (propaga `?desde&hasta`) | UT-247 |
| `/compras-sugeridas/nueva` | Generador de compra sugerida (periodo → proveedor → tabla editable → compra) | UT-247 |
| `/ventas` | Historial, filtros, exportación y acciones de venta | Inventario |
| `/ventas/nueva` | Registro de salida con cliente, pago y productos | Inventario |
| `/ventas/:id/editar` | Edición con reversa de movimientos | Inventario |
| `/movimientos` | Historial de movimientos | UT-31 (básico) |
| `/movimientos/nuevo` | Entrada / salida con vista previa de stock | UT-30 |
| `/mermas/nuevo` | Registro de merma con costo total | UT-21, UT-22 |
| `/ajustes/nuevo` | Ajuste contra stock físico con diferencia | UT-25, UT-35, UT-29 |
| `/categorias`, `/proveedores`, `/reportes`, `/usuarios` | Pendientes (placeholder) | — |

## Pruebas

```
pnpm test
```

Cubren los endpoints REST (`tests/api-*.test.ts`). Mockean la sesión de Supabase
y su cliente para no tocar la BD real. Verifican validación Zod, autenticación,
reglas de negocio (unicidad de nombres, por ejemplo) y forma de las respuestas.
La lógica de dominio (`validations.ts`, `productos.ts`, `categorias.ts`,
`compras-sugeridas.ts`, `dashboard.ts`) se ejecuta tal cual, sin mocks.

Suites relacionadas con UT-247:

- `tests/sugerencias-compra-validation.test.ts` — schemas de query params.
- `tests/api-compras-sugeridas-sugerencias.test.ts` — doble modo del endpoint de sugerencias.
- `tests/api-dashboard-productos-mas-vendidos.test.ts` — top N del dashboard.
- `tests/api-entradas-otro-documento.test.ts` — regresión del contrato `tipo_documento='otro'` que usa el generador.

## Variables de entorno

No se suben claves reales al repositorio. La variable `SUPABASE_SERVICE_ROLE_KEY` es
exclusiva del backend y nunca debe usarse en componentes del frontend. (Solo se usa
en `src/lib/supabase/admin.ts`, y el endpoint verifica la sesión antes de usarla.)

## Arquitectura

- **Lecturas:** `src/lib/data.ts` es el único punto de acceso a datos de las páginas.
Decide entre Supabase y mock según `.env.local`. Las lecturas nuevas específicas del
dashboard (top de más vendidos) viven en `src/lib/dashboard.ts` para no mezclarlas con
las consultas generales; el generador de compras sugeridas usa `src/lib/compras-sugeridas.ts`.
- **Escrituras de producto y categoría:** endpoints REST en `src/app/api/`, con
validación Zod compartida (`src/lib/validations.ts`) y lógica de dominio en
`src/lib/productos.ts` y `src/lib/categorias.ts`.
- **Contrato de retorno:** `src/lib/resultado.ts` define el tipo `Resultado<T>` que
usan todos los módulos de dominio. Los helpers compartidos (por ejemplo
`clienteBackend()`) viven en `src/lib/supabase/backend.ts`.
- **Compras:** formulario → `/api/entradas` → RPC `registrar_entrada`; calcula totales,
  bloquea productos con `FOR UPDATE`, actualiza stock y registra auditoría en una
  sola transacción. La **compra sugerida** reutiliza este mismo endpoint con
  `tipo_documento='otro'`: no hay una entidad paralela; la compra queda como una
  compra normal en `/entradas`.
- **Sugerencias de compra (UT-247):** dos RPC de **solo lectura** (`proveedores_con_sugerencias`
  y `sugerencias_compra`) más una tercera para el ranking del dashboard
  (`ventas_por_producto`). El generador es una UI del cliente que consulta esas RPC
  vía `GET /api/compras-sugeridas/sugerencias` y confirma con `POST /api/entradas`.
  El dashboard muestra el ranking con el mismo rango de fechas que el generador.
- **Movimientos, mermas y ajustes:** Server Actions → RPC de PostgreSQL (todo en una
transacción con `FOR UPDATE`). Las entradas por compra se realizan desde Compras,
no editando `producto.stock_actual` desde el catálogo.
- **Autenticación:** `src/proxy.ts` refresca la sesión en cada request y redirige a
`/login` a quien no haya iniciado sesión.
- **RLS:** cualquier usuario autenticado con perfil `activo` en `public.usuario` tiene
acceso. Hoy solo existe el rol `administrador`; ver `supabase/README.md` para
añadir roles nuevos.

## Notas

- Los componentes de `components/ui` están hechos a mano siguiendo la guía de estilos.
Si el equipo prefiere shadcn/ui, se pueden reemplazar uno por uno sin tocar las pantallas.
- Las validaciones del cliente también existen en la base de datos/RPC; el cliente
solo mejora la experiencia.
