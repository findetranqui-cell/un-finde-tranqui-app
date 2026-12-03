// src/app/(sistema)/mermas/page.tsx
import { redirect } from "next/navigation";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";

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
export default async function MermasRedirect() {
  requerirAccesoPagina("inventario:gestionar");
  redirect("/inventario?tipo=merma");
}