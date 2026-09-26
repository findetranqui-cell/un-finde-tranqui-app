Configuración de Supabase (UT-54):

- config.ts: lee las variables de .env.local
- server.ts: cliente para Server Components, Server Actions y API Routes (con la sesión del usuario)
- client.ts: cliente para el navegador (login)
- admin.ts: cliente con SUPABASE_SERVICE_ROLE_KEY, solo para el backend
