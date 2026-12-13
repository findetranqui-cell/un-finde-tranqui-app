# `supabase/` — Base de datos, migraciones y RPC

Todo lo que vive en esta carpeta es la **única fuente de verdad** del esquema
de la base de datos. No hay scripts SQL sueltos en otras ubicaciones.

## Estructura

```
supabase/
├── config.toml         Configuración de la CLI (puertos locales, Auth, Studio)
├── seed.sql            Datos de ejemplo + admin de desarrollo (idempotente)
└── migrations/         Una carpeta por migración, en orden cronológico
```

## Aplicar migraciones

### Local (Docker)

```bash
supabase start
supabase db reset    # aplica migraciones + seed
```

### Remoto (Supabase hosted)

```bash
supabase link --project-ref <tu-project-ref>
supabase db push     # NO ejecuta seed.sql (es solo para desarrollo local)
```

### Aplicar una migración nueva sin resetear la BD

```bash
supabase migration up
```

`supabase migration up` aplica solo las migraciones pendientes; útil en
entornos donde ya hay datos y no se quiere hacer `reset`.

## Orden de las migraciones

| Migración | Propósito | Notas |
|---|---|---|
| `20260924000000_create_categoria_y_producto.sql` | Esquema inicial (UUID) | Reemplazado por la siguiente. |
| `20260924000001_documentar_tablas_iniciales.sql` | `comment on table` | Documentación. |
| `20260924000002_corregir_categoria_y_producto.sql` | Esquema revisado (IDs enteros, enums) | Base del modelo actual. |
| `20260924000003_crear_proveedor_y_producto_proveedor.sql` | `proveedor` + `producto_proveedor` (con `unique(id_producto, id_proveedor)`) | Cubre CA3 de UT-27 a nivel BD. |
| `20261003000000_categoria_nombre_unico.sql` | Índice único `lower(trim(nombre))` en categorías. | Comprobación previa en `categorias.ts`. |
| `20261005000000_ampliar_esquema_inventario.sql` | `usuario`, `movimiento_inventario`, `merma`, `ajuste_inventario`, `alerta_stock`. | Tipos enum. |
| `20261005000001_triggers_updated_at.sql` | Trigger genérico `tocar_updated_at`. | Aplica a las tablas con `updated_at`. |
| `20261005000002_rpc_inventario.sql` | RPCs de inventario (versión con IDs enteros). | Reemplazado por la versión UUID. |
| `20261005000003_migrar_usuario_a_uuid.sql` | Enlaza `usuario.id_usuario` con `auth.users.id` por email. | Migración destructiva solo para dev. |
| `20261005000004_rpc_inventario_uuid.sql` | Recrea las RPC con `auth.uid()`. | `SECURITY INVOKER`. |
| `20261005000005_rls_politicas_uuid.sql` | Habilita RLS y crea `es_administrador()`. | Política única por tabla. |
| `20261010000000_crear_entradas_compra.sql` | Compras: `entrada`, `detalle_entrada`, `secuencia_entrada`, `auditoria` + RPC `registrar_entrada` y `anular_entrada`. | `SECURITY DEFINER`. |
| `20261011000000_permitir_precio_venta_cero.sql` | Permite `precio_venta = 0` en productos nacidos de compra. | Se completa después. |
| `20261011000001_ampliar_datos_proveedor.sql` | Añade `ruc` (único) y `direccion` al proveedor. | Verificación en app. |
| `20261012000000_crear_ventas_salida.sql` | Ventas: `venta`, `detalle_venta`, `secuencia_venta` + RPC `registrar_venta`, `anular_venta`, `estadisticas_anulaciones_mes`. Triggers de inmutabilidad. | `SECURITY DEFINER`. |
| `20261023000000_sugerencias_compra.sql` | RPC de lectura `proveedores_con_sugerencias`, `sugerencias_compra`. | Solo lectura, `SECURITY INVOKER`. |
| `20261023000001_ventas_por_producto.sql` | RPC de lectura `ventas_por_producto` para el top del dashboard. | Solo lectura, `SECURITY INVOKER`. |
| `20261024000000_baja_producto_con_motivo.sql` | RPC `cambiar_estado_producto` + auditoría. | `SECURITY DEFINER`. |
| `20261024010000_baja_proveedor_con_motivo.sql` | RPC `cambiar_estado_proveedor` + auditoría. | `SECURITY DEFINER`. |
| `20261030000000_producto_proveedores_atomicos.sql` | RPC `actualizar_producto_con_proveedores` (UT-27). | Diff atómico con `FOR UPDATE`, auditoría, validación de compras registradas. |
| `20261031000000_producto_proveedores_nombre_mensaje.sql` | Reemplaza la RPC anterior con nombres de proveedor en `RAISE EXCEPTION`. | Sin cambios funcionales; solo mensajes. |
| `20261103000000_ajuste_especial_documento.sql` | Cabecera `documento_ajuste`; columnas nuevas en `ajuste_inventario` (`id_documento`, `costo_unitario`, `impacto`, `id_movimiento`) y `movimiento_inventario` (`id_documento_ajuste`). | Esquema UT-35. |
| `20261103000001_rpc_ajuste_especial.sql` | RPC `registrar_ajuste_especial` (cabecera + N líneas + Kardex + auditoría, transaccional). | `SECURITY DEFINER`. |

## Usuarios y autenticación

### Local (desarrollo)

`seed.sql` crea automáticamente un admin con credenciales conocidas:

| Email | Contraseña | Rol |
|---|---|---|
| `admin@unfindetranqui.pe` | `admin123` | `administrador` (desarrollo/QA) |
| `admingeneral@unfindetranqui.pe` | `admin123` | `administrador_general` |
| `vendedor@unfindetranqui.pe` | `vendedor123` | `vendedor` |
| `almacenero@unfindetranqui.pe` | `almacenero123` | `almacenero` |

El seed inserta filas en tres tablas:

- `auth.users` — la cuenta (contraseña hasheada con bcrypt vía `pgcrypto`).
- `auth.identities` — la identidad del proveedor `email` que GoTrue necesita.
- `public.usuario` — el perfil de dominio con `rol` y `estado`.

> ⚠️ Solo para desarrollo. Nunca subir este seed a un proyecto productivo.

### Producción (primer admin)

1. Supabase Studio → **Authentication → Users → Add user**.
2. Crear el usuario con email y contraseña.
3. Ejecutar en el SQL Editor:

   ```sql
   insert into public.usuario (id_usuario, nombre, email, rol, estado)
   select id, 'Administrador', email, 'administrador', 'activo'
   from auth.users
   where email = 'tu-admin@tudominio.com';
   ```

4. Iniciar sesión en `/login` con esa cuenta.

### Añadir más usuarios

Mismo flujo: crear en Auth y replicar el perfil en `public.usuario`. El campo
`id_usuario` **debe** coincidir con `auth.users.id` (hay FK).

## Login con código por correo

El login tiene dos pasos (`src/modules/auth/auth.actions.ts`):

1. Correo + contraseña. Se comprueban sin abrir sesión y, si son correctos, Supabase Auth envía un código de 6 dígitos al correo.
2. El usuario escribe el código y recién ahí se crea la sesión.

Las contraseñas las guarda Supabase Auth con bcrypt (`auth.users.encrypted_password`). No se guardan en `public.usuario`.

Al crear un usuario desde `/usuarios`, el correo debe existir (dominio con MX y, si hay `ABSTRACT_EMAIL_KEY`, casilla válida).

### Local

`supabase/config.toml` ya trae la plantilla (`supabase/templates/codigo-verificacion.html`). Los correos no salen a internet: se ven en Mailpit, http://localhost:54324. Después de cambiar `config.toml`, reinicia con `supabase stop` y `supabase start`.

### Nube (Supabase hosted)

1. **Authentication > Emails > SMTP Settings**: activar SMTP propio con Brevo (el dominio `unfindetranqui.com` ya está autenticado ahí con DKIM y DMARC).
   - Sender email: `dev@unfindetranqui.com` (remitente de pruebas; `no-reply@` queda reservado para la web de UFT)
   - Sender name: `Un Finde Tranqui (Pruebas)`
   - Host: `smtp-relay.brevo.com` · Puerto: `587`
   - Usuario: el **Login** de Brevo (Settings > SMTP y API > SMTP). No es `smtp-relay.brevo.com`.
   - Contraseña: una **clave SMTP** propia de este proyecto (no una API key), p. ej. `supabase-pruebas`.
   - Si no llega un correo: Brevo > Transactional > Logs.
2. **Authentication > Emails > Templates > Magic Link**: pegar el contenido de `supabase/templates/codigo-verificacion.html` (usa `{{ .Token }}`). Asunto: `Tu código de acceso - Un Finde Tranqui`.
3. **Authentication > Providers > Email**: Email OTP Length = 6, Email OTP Expiration = 600 segundos.
4. **Authentication > Rate Limits**: revisar el límite de correos por hora (con el SMTP por defecto de Supabase es muy bajo).
5. En el servidor de la app: definir `LOGIN_COOKIE_SECRET` (ver `.env.example`).

### ¿Olvidaste tu contraseña?

Página `/recuperar` (`src/modules/auth/components/recuperar-form.tsx`): el usuario escribe su correo, recibe un código y define una contraseña nueva. Al cambiarla se cierran todas sus sesiones. La respuesta es la misma exista o no la cuenta.

Usa el mismo código del login (plantilla **Magic Link**), así que no necesita configurar otra plantilla. La plantilla "Reset password" no se usa.

## Roles y RLS

Hoy solo existe el rol `administrador` en el enum `public.rol_usuario`. La
política RLS es única para todas las tablas operativas: solo usuarios
autenticados con perfil `activo` y rol `administrador` pueden leer/escribir.

### Añadir un rol nuevo (`inventariado`, `dueno`, etc.)

1. Ampliar el enum (irreversible sin recrear el tipo):

   ```sql
   alter type public.rol_usuario add value 'inventariado';
   ```

2. Crear un helper específico:

   ```sql
   create or replace function public.es_inventariado()
   returns boolean
   language sql stable security definer
   set search_path = public
   as $$
     select exists (
       select 1 from public.usuario
       where id_usuario = auth.uid()
         and rol = 'inventariado'
         and estado = 'activo'
     );
   $$;
   ```

3. Reemplazar la política `solo_administradores` en las tablas que necesiten
   acceso diferenciado por rol (por ejemplo, `producto` con `USING (es_administrador() OR es_inventariado())`).

4. Actualizar el helper `es_administrador()` si la semántica cambia.

5. Añadir el valor al tipo TypeScript (`src/modules/<módulo>/<módulo>.types.ts`) y al mock (`src/db/mock-data.ts`).

## RPC destacadas

### Inventario

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `registrar_movimiento` | `(producto, tipo, cantidad, fecha, motivo, obs)` | INVOKER | Bloquea producto. |
| `registrar_merma` | `(producto, cantidad, fecha, motivo, costo, obs)` | INVOKER | |
| `registrar_ajuste` | `(producto, stock_fisico, fecha, motivo, obs)` | INVOKER | **Deprecado por UT-35** (single-product). Reemplazado por `registrar_ajuste_especial`. |
| `sincronizar_alerta_stock` | `(producto)` | INVOKER | Crea/resuelve alertas. |

### Compras

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `registrar_entrada` | `(proveedor, tipo, serie, número, fecha, igv, obs, items)` | DEFINER | Genera correlativo diario, actualiza stock + precio de proveedor. |
| `anular_entrada` | `(id_entrada, motivo)` | DEFINER | Revierte stock con movimientos inversos. |

### Ventas

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `registrar_venta` | `(serie, tipo_doc, doc, nombre, pago, obs, ip, estación, items)` | DEFINER | Valida SUNAT (> S/ 700), descuenta stock. |
| `anular_venta` | `(id_venta, motivo, ip, estación)` | DEFINER | Valida cupo 30 % mensual. |
| `estadisticas_anulaciones_mes` | `(id_usuario, mes)` | INVOKER | Consulta solo lectura. |

### Ajustes especiales (UT-35)

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `registrar_ajuste_especial` | `(items jsonb, observacion text, ip text, estacion text)` | DEFINER | Cabecera `documento_ajuste` + N líneas + Kardex + auditoría. Bloquea productos con `FOR UPDATE` ordenado. Omite filas con diferencia 0. Valida `motivo` contra los tres motivos formales y `stock_fisico ≥ 0` (CA 3 y CA 4 del HU). |

### Sugerencias y dashboard (UT-247)

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `proveedores_con_sugerencias` | `(desde, hasta)` | INVOKER | Solo lectura. |
| `sugerencias_compra` | `(desde, hasta, id_proveedor)` | INVOKER | Solo lectura. |
| `ventas_por_producto` | `(desde, hasta, limite)` | INVOKER | Top N para el dashboard. |

### Baja / reactivación

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `cambiar_estado_producto` | `(id, estado, motivo)` | DEFINER | Auditoría en `auditoria`. |
| `cambiar_estado_proveedor` | `(id, estado, motivo)` | DEFINER | Auditoría en `auditoria`. |
| `cambiar_estado_categoria` | `(id, estado, motivo)` | DEFINER | Auditoría en `auditoria`. |

### Asociación de proveedores (UT-27)

| RPC | Firma | Modo | Notas |
|---|---|---|---|
| `actualizar_producto_con_proveedores` | `(id_producto, producto_jsonb, proveedores_jsonb)` | DEFINER | Diff atómico con `FOR UPDATE`, valida compras registradas y estado del proveedor, audita cada cambio. |

Reglas que aplica (ver migración `20261030000000` y `20261031000000`):

- **`FOR UPDATE`** sobre `producto` y sobre las filas de `producto_proveedor` del
  producto. Serializa ediciones concurrentes.
- **Diff**: `actuales - nuevos` = eliminados, `nuevos - actuales` = añadidos,
  intersección = comunes (solo se actualiza precio si cambió).
- **Eliminados**: rechaza si existe `detalle_entrada` con `entrada.estado='registrada'`
  del par producto-proveedor. Las compras anuladas **no** bloquean.
- **Añadidos**: rechaza si el proveedor no existe o está inactivo. Si el proveedor
  inactivo ya estaba asociado (es "común"), no se valida — se conserva.
- **Auditoría**: una fila por par añadido (`accion='crear'`), eliminado (`accion='anular'`)
  o con cambio de precio (`accion='editar'`). Reutiliza el `CHECK` ya existente en
  `auditoria.accion`; no hace falta migrar el enum.
- **Mensajes de error**: los dos `RAISE EXCEPTION` de dominio identifican al proveedor
  por nombre (no por ID) desde la migración `20261031000000`.

Cómo verificarla manualmente (local):

```sql
-- 1) Estado actual del producto antes de editar
select id_producto, id_proveedor, precio_compra
from public.producto_proveedor
where id_producto = 42;

-- 2) Hacer la edición desde la UI (guardar cambios en /productos/42/editar)

-- 3) Estado después
select id_producto, id_proveedor, precio_compra
from public.producto_proveedor
where id_producto = 42;

-- 4) Auditoría de la operación
select accion, detalle, created_at
from public.auditoria
where tabla = 'producto_proveedor' and id_registro = 42
order by created_at desc;
```

## Seed

`seed.sql` es idempotente: cada bloque tiene un `where not exists` o un
`on conflict do nothing` para poder ejecutarse varias veces sin duplicar datos.

Contenido:

1. Categorías base (Vino, Whisky, Ron, Vodka, Pisco, Cerveza).
2. Proveedores activos.
3. Productos con stock variado (algunos bajo mínimo para que el dashboard
   muestre alertas y reposición).
4. Relaciones `producto_proveedor` con precios.
5. **Usuario admin de desarrollo** (email + contraseña conocidos).
6. Movimientos de los últimos 14 días.
7. Mermas.
8. Ajustes de inventario.
9. Alertas de stock (vía `sincronizar_alerta_stock()`).

## Helpers de RLS

| Función | Retorno | Modo | Uso |
|---|---|---|---|
| `es_administrador()` | boolean | DEFINER | Usada en todas las políticas RLS. |
| `usuario_actual_id()` | uuid | INVOKER | `auth.uid()`. |
| `usuario_registrado()` | boolean | INVOKER | ¿Hay perfil activo? |

`es_administrador()` es `SECURITY DEFINER` para poder leer `public.usuario` sin
activar recursión en la propia RLS. `SET search_path = public` evita inyección
de esquemas.

## Convenciones

- **Una migración por feature**, con nombre `YYYYMMDDHHMMSS_descripcion.sql`.
- **Idempotencia**: usar `create or replace`, `if not exists`, `drop ... if exists`.
- **`SECURITY DEFINER`** solo cuando la RPC necesita leer tablas que el usuario
  no puede leer por RLS (por ejemplo, `usuario` desde `es_administrador()`).
  En el resto, `SECURITY INVOKER` para respetar la RLS.
- **`SET search_path = public`** en todas las funciones para evitar búsquedas
  ambiguas.
- **`REVOKE ... FROM public, anon` + `GRANT ... TO authenticated`** en toda RPC.
- **`NOTIFY pgrst, 'reload schema'`** al final de las migraciones que crean
  funciones nuevas (PostgREST cachea el esquema hasta que se le notifica).
- **Mensajes de error**: `RAISE EXCEPTION` con texto en español, apto para
  mostrar al usuario tal cual (llega a HTTP 400 vía `errorBD` en `src/modules/*/*.service.ts`).
- **RPC con `auth.uid()` → endpoint con `clienteSesionBackend`.** Toda RPC
  `SECURITY DEFINER` que lea `auth.uid()` (por ejemplo `registrar_ajuste_especial`)
  **debe** invocarse desde un endpoint que use `clienteSesionBackend()`, no
  `clienteBackend()`. Con el admin client (service role) el JWT no viaja,
  `auth.uid()` llega `null` y la RPC rechaza incluso a un administrador válido.
  Es el bug que se corrigió en productos, categorías, proveedores, entradas y
  ventas; la suite `tests/inventario/api-ajustes.test.ts` verifica explícitamente que este
  endpoint no reintroduce el problema.