# Un Finde Tranqui — Aplicación web

Base de la aplicación web para gestionar el inventario de la licorería **Un Finde Tranqui**.

## Tecnologías

- Next.js con App Router
- React y TypeScript
- Tailwind CSS
- Supabase / PostgreSQL

## Inicio local

1. Copia `.env.example` como `.env.local`.
2. Completa las variables con los datos del proyecto Supabase.
3. Ejecuta:

```bash
npm install
npm run dev
```

La aplicación estará disponible en `http://localhost:3000`.

## Estructura inicial

```text
src/app/              Pantallas de la aplicación
src/app/api/          Endpoints del backend
src/components/       Componentes reutilizables
src/lib/supabase/     Utilidades de conexión con Supabase
```

## Trabajo del Sprint 1

- **UT-54:** conexión del backend con Supabase y endpoint de productos.
- **UT-55:** formulario de registro de productos en el frontend.
- **UT-56:** prueba del endpoint y verificación del registro en la base de datos.

## Variables de entorno

No se suben claves reales al repositorio. La variable `SUPABASE_SERVICE_ROLE_KEY` es exclusiva del backend y nunca debe usarse en componentes del frontend.
