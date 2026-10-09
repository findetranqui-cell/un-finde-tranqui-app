# `supabase/` — Base de datos de Un Finde Tranqui

Carpeta de trabajo con la CLI de Supabase. **Las migraciones son la única
fuente de verdad del esquema.**

> **Nota sobre nomenclatura**: todas las tablas usan **singular**
> (`producto`, `categoria`, `proveedor`, `venta`, `movimiento_inventario`,
> `usuario`, `entrada`, `serie`, `stock_actual`, `auditoria`, `alerta_stock`,
> `detalle_entrada`, `detalle_venta`) para alinearse con lo que consulta el
> código TypeScript de `src/lib/data.ts`.

## Contenido

| Archivo | Qué es |
|---|---|
| `config.toml` | Configuración de Supabase CLI. |
| `migrations/` | Migraciones versionadas. |
| `seed.sql` | Datos iniciales: 4 usuarios demo + catálogo + 2 ventas. |
| `revisar_esquema.sql` | Utilidad manual de inspección. |

## Migraciones

| Archivo | Qué hace |
|---|---|
| `20261007000000_esquema_inventario.sql` | Esquema completo: usuario, categoria, proveedor, producto, entrada, venta, movimiento_inventario, stock_actual, serie, auditoria + triggers + vista. |
| `20261008000000_rpc_ventas.sql` | RPCs transaccionales: `registrar_venta`, `editar_venta`, `anular_venta`, `siguiente_correlativo`, `usuario_actual_id`. |

## Cómo aplicarlas

Local (con Docker):

```bash
supabase start
supabase db reset      # aplica migraciones + seed
```

Remoto (hosted):

```bash
supabase link --project-ref <tu-project-ref>
supabase db push       # NO ejecuta seed.sql
```

## Usuarios demo (seed local)

| Email | Contraseña | Rol |
|---|---|---|
| `ana@unfindetranqui.pe` | `admin123` | administrador |
| `luis@unfindetranqui.pe` | `user123` | almacen |
| `maria@unfindetranqui.pe` | `user123` | caja |
| `carlos@unfindetranqui.pe` | `user123` | auditor |

En producción, crear el primer admin desde **Studio → Authentication → Users**
y luego insertar su fila en `public.usuario` (el seed NO se ejecuta en hosted).

## Reglas de la RPC de venta

- **El correlativo se genera en el servidor** (tabla `serie`) para evitar
  race conditions si dos cajas venden al mismo tiempo.
- **Los movimientos son append-only**. Editar o anular una venta NO los borra:
  se crea un movimiento inverso con `id_movimiento_origen` apuntando al
  original y `motivo_especial = 'reversion_edicion' | 'reversion_anulacion'`.
- **El detalle anterior no se borra**: se marca `estado = 'anulado'` y se
  insertan nuevas líneas con `estado = 'activo'`.
- El stock se recalcula por triggers a partir de los movimientos. La tabla
  `stock_actual` es solo cache; nunca escribirla desde la aplicación.
