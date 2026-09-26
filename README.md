# Un Finde Tranqui — Aplicación web

Base de la aplicación web para gestionar el inventario de la licorería **Un Finde Tranqui**.

## Tecnologías

- Next.js con App Router
- React y TypeScript
- Tailwind CSS
- Supabase / PostgreSQL (+ Supabase Auth)
- React Hook Form + Zod, Recharts, Sonner, Lucide Icons
- Vitest (pruebas)

## Inicio local

1. Copia `.env.example` como `.env.local`.
2. Completa las variables con los datos del proyecto Supabase.
3. Ejecuta:

```bash
npm install
npm run dev
```

La aplicación estará disponible en `http://localhost:3000`.
Sin `.env.local` la app funciona con **datos de prueba** (no guarda nada).

## Estructura

```text
src/app/(sistema)/    Pantallas con barra de navegación (dashboard, productos, movimientos...)
src/app/login/        Acceso al sistema (Supabase Auth)
src/app/api/          Endpoints del backend (productos)
src/app/actions/      Server Actions (movimientos, mermas, ajustes, cerrar sesión)
src/components/       Componentes reutilizables (ui/, productos/, inventario/...)
src/lib/supabase/     Clientes de Supabase (navegador, servidor y admin)
src/lib/              data.ts (lecturas), productos.ts (lógica del endpoint), validations.ts (Zod)
src/proxy.ts          Refresca la sesión y manda a /login a quien no inició sesión
supabase/             Scripts SQL (tablas faltantes, funciones RPC, RLS)
tests/                Pruebas con Vitest
```

## Trabajo del Sprint 1

- **UT-54:** conexión del backend con Supabase y endpoint de productos.
  → `src/lib/supabase/`, `src/lib/productos.ts`, `src/app/api/productos/route.ts` y `[id]/route.ts`
- **UT-55:** formulario de registro de productos en el frontend.
  → `src/components/productos/producto-form.tsx` (envía a `POST /api/productos`)
- **UT-56:** prueba del endpoint y verificación del registro en la base de datos.
  → `tests/api-productos.test.ts` (`npm test`) + verificación manual abajo.

### Endpoint de productos

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/api/productos` | Lista los productos con su categoría |
| POST | `/api/productos` | Registra un producto (y sus proveedores). 201 si OK, 400 si los datos son inválidos, 401 sin sesión |
| GET | `/api/productos/:id` | Un producto con sus proveedores |
| PUT | `/api/productos/:id` | Modifica un producto (el stock no se cambia aquí) |

### Verificación manual (UT-56)

1. `npm run dev` e inicia sesión.
2. Ve a **Productos → Nuevo producto**, completa el formulario y guarda.
3. En Supabase > Table Editor > `producto`, confirma que aparece la fila nueva.
4. Prueba datos inválidos (precio 0, stock con decimales, nombre vacío): el formulario
   y el endpoint deben rechazarlos.

## Variables de entorno

No se suben claves reales al repositorio. La variable `SUPABASE_SERVICE_ROLE_KEY` es exclusiva del backend y nunca debe usarse en componentes del frontend. (Solo se usa en `src/lib/supabase/admin.ts`, y el endpoint verifica la sesión antes de usarla.)

## Pantallas incluidas

| Ruta | Pantalla | HU |
|---|---|---|
| `/login` | Acceso al sistema | UT-8 |
| `/dashboard` | 4 KPIs, gráfico 14 días, tabla de reposición | UT-36, UT-38, UT-39, UT-41 |
| `/productos` | Listado con búsqueda, filtros, orden, paginación y exportar CSV | UT-15, UT-18 |
| `/productos/nuevo` | Registro de producto (3 bloques + proveedores) | UT-14, UT-19, UT-27, UT-28 |
| `/productos/[id]/editar` | Edición de producto | UT-16, UT-17 |
| `/movimientos` | Historial de movimientos | UT-31 (básico) |
| `/movimientos/nuevo` | Entrada / salida con vista previa de stock | UT-30 |
| `/mermas/nuevo` | Registro de merma con costo total | UT-21, UT-22 |
| `/ajustes/nuevo` | Ajuste contra stock físico con diferencia | UT-25, UT-35, UT-29 |
| `/categorias`, `/proveedores`, `/reportes`, `/usuarios` | Pendientes (placeholder) | — |

## Conexión con Supabase

Sin `.env.local` la app usa datos de prueba. Para usar la base real:

1. Copiar `.env.example` como `.env.local` y poner la URL y la Publishable key
   (Supabase > Project Settings > API Keys). **No subir `.env.local` a GitHub.**
2. En Supabase > SQL Editor ejecutar, en este orden:
   - `supabase/crear_tablas_faltantes.sql` (las 7 tablas del diagrama ER que faltan)
   - `supabase/rpc_inventario.sql` (funciones que registran movimientos/mermas/ajustes
     y actualizan el stock en una transacción)
3. Crear un usuario en Supabase > Authentication > Users y registrar el **mismo
   email** en la tabla `usuario` (así se sabe quién hizo cada operación).
4. Reiniciar `npm run dev`. Ahora todas las páginas piden login.

Si una tabla o columna se llama distinto en la BD, el error aparece en pantalla y
se corrige en `src/lib/data.ts`. Para ver el esquema real:
`supabase/revisar_esquema.sql`.

Archivos clave: `src/lib/supabase/` (clientes), `src/proxy.ts` (sesión y
redirección a /login), `src/lib/data.ts` (lecturas), `src/app/api/productos` (escritura de productos),
`src/app/actions/inventario.ts` (movimientos, mermas y ajustes).
Antes de publicar: `supabase/rls_basico.sql` (solo usuarios con sesión).

## Notas
- Los componentes de `components/ui` están hechos a mano siguiendo la guía de estilos.
  Si el equipo prefiere shadcn/ui, se pueden reemplazar uno por uno sin tocar las pantallas.
- Las validaciones del lado del cliente (stock insuficiente, etc.) también deben
  existir en la base de datos/RPC; el cliente solo mejora la experiencia.
