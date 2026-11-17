// src/app/(sistema)/mermas/page.tsx
import { redirect } from "next/navigation";

/**
 * Unificación de Mermas y Ajustes → módulo "Inventario" (D3).
 *
 * Este archivo reemplaza la página histórica de mermas por un redirect a
 * `/inventario?tipo=merma`, para que los bookmarks y enlaces externos
 * sigan funcionando y muestren la lista filtrada por mermas.
 *
 * Las rutas `/mermas/nuevo` y `/mermas/[id]` NO se tocan: la creación y
 * el detalle de merma siguen viviendo en su módulo original (D4).
 */
export default function MermasRedirect() {
  redirect("/inventario?tipo=merma");
}