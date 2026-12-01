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
src/app/                    SOLO rutas de Next.js (páginas delgadas y endpoints)
  (sistema)/                Pantallas con barra de navegación (route group, no aparece en la URL)
  login/                    Acceso al sistema (Supabase Auth)
  api/                      Endpoints del backend: validan y llaman al service del módulo
src/modules/<módulo>/       Todo lo de un módulo del negocio en un solo lugar:
  components/               Componentes de React del módulo
  <módulo>.queries.ts       Lecturas (lo que usan las páginas)
  <módulo>.service.ts       Lógica de los endpoints (crear, editar, dar de baja…)
  <módulo>.schema.ts        Schemas de Zod (cliente y servidor)
  <módulo>.types.ts         Tipos del dominio
                            Módulos: auth, categorias, compras-sugeridas, dashboard, entradas,
                            inventario (ajustes y movimientos), kardex, limpieza-registros,
                            mermas, productos, proveedores, reportes, ventas
src/shared/                 Lo que usan varios módulos
  ui/                       Botones, modal, tarjetas, campos, pills
  layout/                   Barra de navegación
  components/               Modales compartidos (motivo, reactivar)
  utils/                    Formatos (index.ts), Resultado<T>, notificaciones
  types.ts, validations.ts  Tipos y helpers de Zod comunes
src/db/                     Acceso a datos: clientes de Supabase, helpers de consulta, mock-data
src/integrations/           APIs externas: RUC/DNI (Decolecta), teléfono/correo (Abstract)
src/proxy.ts                Refresca la sesión y manda a /login a quien no inició sesión
supabase/                   Migraciones, seed y configuración de la CLI (ver supabase/README.md)
tests/<módulo>/             Pruebas con Vitest, agrupadas igual que src/modules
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
| `20261030000000_producto_proveedores_atomicos.sql` | RPC atómica que aplica diff de proveedores al editar un producto (UT-27). |
| `20261031000000_producto_proveedores_nombre_mensaje.sql` | Reemplaza la RPC anterior con nombres de proveedor en los mensajes de error. |
| `20261103000000_ajuste_especial_documento.sql` | Cabecera `documento_ajuste` + columnas `id_documento`, `costo_unitario`, `impacto`, `id_movimiento` en `ajuste_inventario`; `id_documento_ajuste` en `movimiento_inventario`. |
| `20261103000001_rpc_ajuste_especial.sql` | RPC `registrar_ajuste_especial`: cabecera + N líneas + Kardex + auditoría en una transacción. |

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
se corrige en `src/modules/<módulo>/<módulo>.queries.ts`. Para inspeccionar el esquema real:
`supabase/revisar_esquema.sql`.

## Endpoints

| Método | Ruta | Qué hace | HU |
|---|---|---|---|
| GET | `/api/categorias` | Lista categorías (`?estado=activo` filtra) | UT-65 |
| POST | `/api/categorias` | Registra categoría. 201 OK, 400 inválido, 401 sin sesión, 409 nombre duplicado | UT-74 |
| GET | `/api/productos` | Lista paginada (`pagina`, `limite`, `busqueda`, `id_categoria`, `estado`) | UT-57 |
| POST | `/api/productos` | Registra producto con proveedores. 201 OK, 400 inválido, 401 sin sesión | UT-54 |
| GET | `/api/productos/:id` | Detalle con proveedores | UT-58 |
| PUT | `/api/productos/:id` | Modifica producto y sus asociaciones de proveedores. 200 OK, 400 (validación, proveedor inactivo, desasociación bloqueada), 404 (producto inexistente), 409 (asociación duplicada) | UT-68, UT-27 |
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
| POST | `/api/ajustes` | Registra un ajuste especial multiproducto con trazabilidad (IP, supervisor, impacto neto). 201 OK, 400 (validación CA 3 / CA 4 / sin diferencias), 401 sin sesión, 500 (RPC no disponible) | UT-35 |
| GET | `/api/compras-sugeridas/sugerencias` | Sin `id_proveedor` → proveedores con productos bajo mínimo y ventas en el periodo. Con `id_proveedor` → productos sugeridos de ese proveedor. | UT-247 |
| GET | `/api/dashboard/productos-mas-vendidos` | Top N de productos por cantidad vendida en un periodo, con stock y mínimo | UT-247 |

Los **movimientos, mermas y ajustes no tienen endpoint REST**: van por Server Actions
(`src/modules/inventario/inventario.actions.ts`), que llaman a las RPC transaccionales de PostgreSQL
para registrar y actualizar stock en una sola transacción.

> **Nota (UT-35):** el flujo de **ajuste especial multiproducto** sí tiene endpoint REST (`POST /api/ajustes`) porque necesita capturar `x-forwarded-for` y `x-estacion` del request para la auditoría avanzada. La Server Action `registrarAjuste` queda deprecada y solo sirve al flujo single-product heredado de UT-25/UT-29.

### Convenciones de la API

- **Cuerpos:** JSON. Un body no parseable devuelve 400 con `{ error: "El cuerpo debe ser JSON" }`.
- **Errores de validación:** 400 con `{ error, detalles: [{ campo, mensaje }] }`. Zod produce la lista.
- **Sesión requerida:** los POST/PUT/PATCH devuelven 401 con `{ error: "Debes iniciar sesión" }` si no hay sesión.
- **Éxito:** `{ data, mensaje }` con el código 201 (creación) o 200 (actualización).
- Los mensajes de error que devuelve el backend son **de dominio** (aptos para mostrar en el toast del formulario). Los detalles técnicos quedan en el log del servidor.
- Los endpoints de **solo lectura** nuevos (`/api/compras-sugeridas/sugerencias` y `/api/dashboard/productos-mas-vendidos`) devuelven `{ data }` sin `mensaje` y mapean los `RAISE EXCEPTION` de PostgreSQL (código `P0001`) a HTTP 400 con el mensaje tal cual, porque están redactados para el usuario final.
- **RPCs que identifican al responsable** (leen `auth.uid()` internamente, como `actualizar_producto_con_proveedores`, `registrar_entrada`, `registrar_venta`, `registrar_ajuste_especial`): los endpoints que las llaman usan **`clienteSesionBackend()`** (conserva el JWT) y no `clienteBackend()` (que puede devolver el admin client con `SERVICE_ROLE_KEY` y sin sesión). Este patrón se aplica en `entradas.ts`, `ventas.ts`, `productos/[id]/route.ts` y `ajustes/route.ts` desde UT-27/UT-35.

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
7. **UT-27 · Asociar proveedores a productos** — verifica los 5 criterios:
   - **CA1 (asociación)**: abre la ficha de edición de un producto (`/productos/[id]/editar`),
     clic en **"Asociar otro proveedor"**, elige uno activo, escribe el precio de compra y guarda.
     Debe persistir 1 fila en `producto_proveedor` y 1 fila en `auditoria` con `accion='crear'`.
   - **CA2 (varios)**: añade un segundo proveedor. La ficha muestra ambos; la columna
     "Proveedor" en `/productos` los concatena.
   - **CA3 (duplicado)**: intenta asociar el mismo proveedor dos veces en el mismo
     formulario → error de validación. En dos pestañas abiertas a la vez, guarda primero
     una → la segunda recibe 409 "Ya existe una asociación con ese proveedor".
   - **CA4 (desasociación)**: quita un proveedor **sin compras registradas** → se elimina
     de BD + auditoría `anular`. Registra una compra con ese proveedor, intenta quitarlo →
     400 con el nombre del proveedor en el mensaje. Anula la compra, reintenta → ahora sí funciona.
   - **CA5 (proveedor inactivo)**: da de baja un proveedor que ya está asociado. En la ficha
     aparece como `<option disabled>` con sufijo `(inactivo)` y se conserva al guardar
     sin tocar. Otros proveedores inactivos no aparecen en el selector. Si intentas
     añadir uno por API directa, recibes 400.
   - La RPC `actualizar_producto_con_proveedores` corre `FOR UPDATE` sobre el producto
     y sus filas de `producto_proveedor`, y aplica diff (añadidos / eliminados / cambios
     de precio) en una sola transacción.
8. **UT-35 · Ajuste especial multiproducto** — verifica el flujo completo:
   - Entra a `/ajustes/nuevo` (nav: **Ajustes** → **Nuevo ajuste**). La grilla debe estar vacía con un `EmptyState` "Aún no hay productos en el ajuste".
   - Escribe el nombre de un producto en el buscador → aparece la lista con `nombre · capacidad` y stock actual. Selecciona uno → se inserta una fila con **Stock teórico**, **Costo unitario** (o "Sin costo" si no tiene proveedor), **Stock físico** vacío y **Motivo** en "Selecciona…".
   - Repite con un segundo producto (uno con costo real, otro sin proveedor) para cubrir ambos casos.
   - Digita `stock_fisico` en la primera fila igual al teórico → columna **Ajuste** muestra "Sin variación" en pill neutral, el motivo se deshabilita en "No aplica" y se muestra un `Alert` informando cuántas filas se omitirán del Kardex (CA 6).
   - En la segunda fila, digita `stock_fisico` menor al teórico → **Ajuste** `−N` en rojo, **Impacto** `−S/ X` en rojo. Cambia el valor a mayor al teórico → `+N` en verde, impacto `+S/ X` en verde. Verifica que el **Impacto neto** global en el pie cambia en tiempo real (CA 2 y CA 5).
   - Intenta confirmar sin motivo en una fila con diferencia ≠ 0 → error inline "Debe seleccionar un motivo de ajuste válido para cada producto afectado" + toast "Revisa los campos marcados en rojo" (CA 4).
   - Ingresa un `stock_fisico` negativo → error inline "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema" (CA 3).
   - Con todo válido, clic en **Aplicar ajuste general** → se abre el modal de confirmación con secciones **Ingresos (+)**, **Salidas (−)** y **Impacto neto** (CA 7).
   - Clic en **Cancelar / Regresar** → el modal se cierra **sin perder** filas ni valores digitados (CA 8).
   - Vuelve a abrir el modal y clic en **Sí, aplicar al Kardex** → toast de éxito con conteo de líneas, redirección a `/ajustes` (CA 9).
   - En **Supabase Studio** verifica: 1 fila en `documento_ajuste` (con `id_usuario`, `ip_registro`, `estacion`, `lineas_procesadas`, `impacto_financiero`), N filas en `ajuste_inventario` (solo con `diferencia ≠ 0`, con `id_documento` y `id_movimiento`), N filas en `movimiento_inventario` (`entrada` o `salida` según signo, con `id_documento_ajuste`), 1 fila en `auditoria` (`tabla='documento_ajuste'`). `producto.stock_actual` actualizado a `stock_fisico` en cada producto afectado (CA 10 y CA 11).
   - En `/ajustes` el historial debe mostrar las nuevas filas agrupadas por `#documento`, con las columnas **Documento** e **Impacto** visibles. Las filas antiguas (pre-UT-35) muestran `—`. El KPI "Impacto financiero neto" aparece en el resumen superior.
   - Regresión API: `POST /api/ajustes` con `items: []` → 400; con `stock_fisico: -1` → 400 "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema"; con `motivo: "Otro"` → 400 "Debe seleccionar un motivo de ajuste válido para cada producto afectado"; sin sesión → 401; con RPC no migrada → 500 "El servicio de ajustes no está disponible".

## Pantallas incluidas

| Ruta | Pantalla | HU |
|---|---|---|
| `/login` | Acceso al sistema | UT-8 |
| `/dashboard` | 4 KPIs, top 10 más vendidos (con acceso al generador), gráfico 14 días, tabla de reposición | UT-36, UT-38, UT-39, UT-41, UT-247 |
| `/productos` | Listado con búsqueda, filtros, orden, paginación y exportar CSV | UT-15, UT-18, UT-57 |
| `/productos/nuevo` | Registro de producto (3 bloques + proveedores) | UT-14, UT-19, UT-27, UT-28 |
| `/productos/[id]/editar` | Edición de producto y asociaciones de proveedores | UT-16, UT-17, UT-27 |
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
| `/ajustes` | Historial de ajustes con documento, costo e impacto financiero neto | UT-32, UT-37, UT-35 |
| `/ajustes/nuevo` | Ajuste especial multiproducto con autocompletado, impacto en vivo y modal de confirmación | UT-35 |
| `/categorias`, `/proveedores`, `/reportes`, `/usuarios` | Pendientes (placeholder) | — |

## Pruebas

```
pnpm test
```

Cubren los endpoints REST (`tests/api-*.test.ts`). Mockean la sesión de Supabase
y su cliente para no tocar la BD real. Verifican validación Zod, autenticación,
reglas de negocio (unicidad de nombres, por ejemplo) y forma de las respuestas.
La lógica de dominio (`validations.ts`, `productos.ts`, `categorias.ts`,
`compras-sugeridas.ts`, `dashboard.ts`, `ajustes.ts`) se ejecuta tal cual, sin mocks.

Suites relacionadas con UT-247:

- `tests/compras-sugeridas/sugerencias-compra-validation.test.ts` — schemas de query params.
- `tests/compras-sugeridas/api-compras-sugeridas-sugerencias.test.ts` — doble modo del endpoint de sugerencias.
- `tests/dashboard/api-dashboard-productos-mas-vendidos.test.ts` — top N del dashboard.
- `tests/entradas/api-entradas-otro-documento.test.ts` — regresión del contrato `tipo_documento='otro'` que usa el generador.

Suites relacionadas con UT-27:

- `tests/productos/api-productos-proveedores.test.ts` — cubre los 5 criterios de aceptación,
  validaciones Zod, mapeo de errores `P0001`/`23505`/`PGRST202` y el guard defensivo
  de `POST /api/productos` (creación A1). No ejecuta la RPC SQL (eso queda cubierto
  por el checklist manual de la sección "Verificación manual", paso 7).
- `tests/productos/api-producto-detalle.test.ts` — ajustado para reflejar el uso de
  `clienteSesionBackend` en el `PUT`.

Suites relacionadas con UT-35:

- `tests/inventario/ajuste-especial-validation.test.ts` — schemas Zod del ajuste especial:
  mensajes literales del CA 3 y CA 4, duplicados, límites (1..200 filas),
  observación ≤ 500 caracteres.
- `tests/inventario/api-ajustes.test.ts` — handler `POST /api/ajustes`: happy path (incluida
  la verificación de que **no** se llama a `clienteBackend`), captura de
  `x-forwarded-for`/`x-estacion`, 400 de Zod con los mensajes del HU, 401 sin
  sesión, mapeo de `P0001`/`PGRST202`, y modo prueba.

## Variables de entorno

No se suben claves reales al repositorio. La variable `SUPABASE_SERVICE_ROLE_KEY` es
exclusiva del backend y nunca debe usarse en componentes del frontend. (Solo se usa
en `src/db/supabase/admin.ts`, y el endpoint verifica la sesión antes de usarla.)

## Arquitectura

- **Lecturas:** `src/modules/<módulo>/<módulo>.queries.ts` es el único punto de acceso a datos de las páginas.
Decide entre Supabase y mock según `.env.local`. Las lecturas nuevas específicas del
dashboard (top de más vendidos) viven en `src/modules/dashboard/dashboard.service.ts` para no mezclarlas con
las consultas generales; el generador de compras sugeridas usa `src/modules/compras-sugeridas/compras-sugeridas.service.ts`.
- **Escrituras de producto y categoría:** endpoints REST en `src/app/api/`, con
validación Zod compartida (`src/modules/<módulo>/<módulo>.schema.ts`) y lógica de dominio en
`src/modules/productos/productos.service.ts` y `src/modules/categorias/categorias.service.ts`.
- **Contrato de retorno:** `src/shared/utils/resultado.ts` define el tipo `Resultado<T>` que
usan todos los módulos de dominio. Los helpers compartidos (por ejemplo
`clienteBackend()`) viven en `src/db/supabase/backend.ts`.
- **Asociación de proveedores a productos (UT-27):** el `PUT /api/productos/:id`
mantiene el contrato *replace-all* (recibe el producto completo y su array de
proveedores), pero internamente viaja a la RPC `actualizar_producto_con_proveedores`
(`SECURITY DEFINER`, transaccional). La RPC bloquea el producto y sus filas actuales
de `producto_proveedor` con `FOR UPDATE`, calcula el diff (añadidos / eliminados /
cambios de precio), rechaza añadir proveedores inactivos, rechaza quitar pares con
compras registradas (las anuladas no cuentan) y deja una fila en `auditoria` por
cada cambio. La creación (`POST /api/productos`) sigue gestionando la asociación
en TypeScript con un guard defensivo (`guardarProveedores(..., soloActivos=true)`),
porque en alta no hay pares previos ni compras que bloqueen.
- **Compras:** formulario → `/api/entradas` → RPC `registrar_entrada`; calcula totales,
  bloquea productos con `FOR UPDATE`, actualiza stock y registra auditoría en una
  sola transacción. La **compra sugerida** reutiliza este mismo endpoint con
  `tipo_documento='otro'`: no hay una entidad paralela; la compra queda como una
  compra normal en `/entradas`.
- **Ajuste especial (UT-35):** formulario multiproducto → `POST /api/ajustes` → RPC
  `registrar_ajuste_especial`. La RPC agrupa N líneas en un `documento_ajuste`,
  bloquea los productos con `FOR UPDATE` ordenado, omite filas con diferencia 0,
  escribe el Kardex por cada línea efectiva (entrada si sobrante, salida si faltante),
  actualiza `stock_actual` y registra auditoría con IP, estación e impacto financiero.
  El costo unitario se toma del último `producto_proveedor.precio_compra`; si no hay
  proveedor, el impacto de esa línea es 0 ("Sin costo" en la UI). El endpoint usa
  `clienteSesionBackend()` porque la RPC es `SECURITY DEFINER` y lee `auth.uid()`
  para el supervisor firmante.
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
- **`PUT /api/productos/:id` y `POST /api/productos` usan clientes distintos** por
una razón funcional: el `PUT` invoca una RPC que lee `auth.uid()` y necesita el JWT
(`clienteSesionBackend`); el `POST` no (`clienteBackend` o admin client funcionan igual).
El mismo criterio ya regía para `entradas.ts`, `ventas.ts` y desde UT-35 para
`ajustes/route.ts`.
- El flujo **single-product** de ajustes (`AjusteForm`, Server Action `registrarAjuste`,
  `ajusteSchema`, RPC `registrar_ajuste` y catálogo `MOTIVOS_AJUSTE`) queda **deprecado**
  tras UT-35. Se conserva funcional hasta la limpieza posterior; no se debe usar en
  pantallas nuevas.