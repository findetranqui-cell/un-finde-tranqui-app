// src/app/(sistema)/ajustes/page.tsx
import { redirect } from "next/navigation";

/**
 * Unificación de Mermas y Ajustes → módulo "Inventario" (D3).
 *
 * Este archivo reemplaza la página histórica de ajustes por un redirect a
 * `/inventario?tipo=ajuste`, para que los bookmarks y enlaces externos
 * sigan funcionando y muestren la lista filtrada por ajustes.
 *
 * Las rutas `/ajustes/nuevo` NO se tocan: la creación de ajuste sigue
 * viviendo en su módulo original (D4).
 */
export default function AjustesRedirect() {
  redirect("/inventario?tipo=ajuste");
}