import { redirect } from "next/navigation";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";

/**
 * UT-247 · Punto de entrada del módulo de compras sugeridas.
 *
 * El módulo tiene una única pantalla operativa (`/compras-sugeridas/nueva`),
 * porque la HU habla de "generar" la compra, no de mantener un listado de
 * sugerencias (esas compras ya viven en /entradas como compras normales).
 *
 * Este redirect permite que el navbar y los enlaces externos apunten a una
 * URL estable `/compras-sugeridas` sin obligar a los usuarios a recordar el
 * sufijo `/nueva`. Cualquier query string (?desde&hasta) se propaga.
 */
export default async function Page({
  searchParams,
}: PageProps<"/compras-sugeridas">) {
  await requerirAccesoPagina("compras:ver");
  const sp = await searchParams;
  const qs = new URLSearchParams();
  if (typeof sp.desde === "string") qs.set("desde", sp.desde);
  if (typeof sp.hasta === "string") qs.set("hasta", sp.hasta);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  redirect(`/compras-sugeridas/nueva${suffix}`);
}
