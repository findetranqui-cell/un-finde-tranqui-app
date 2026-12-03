import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeft } from "lucide-react";
import { getProductoOpciones } from "@/modules/productos/productos.opciones";
import { getCostosPromedio } from "@/modules/inventario/ajustes.service";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { AjusteEspecialForm } from "@/modules/inventario/components/ajuste-especial-form";
import type { ProductoAjuste } from "@/modules/inventario/components/producto-autocomplete";

export const metadata: Metadata = { title: "Nuevo ajuste especial" };

/**
 * UT-35 · Ajuste de inventario contra stock físico (multiproducto).
 *
 * Esta página es server-only y no escribe nada: carga en el servidor los
 * productos activos con su stock teórico (`stock_actual`) y su costo unitario
 * (promedio de los precios de compra de todos sus proveedores), y delega toda
 * la interacción al componente cliente `AjusteEspecialForm`.
 *
 * El enriquecimiento con `costo_unitario` y `proveedores_count` (CA 1) se hace
 * aquí y no en el cliente para que el formulario no tenga que hacer una segunda
 * llamada a `/api/...` al montarse. `getCostosPromedio()` corre en una sola
 * query por lote y devuelve un Map vacío si la tabla no existe (entorno sin seed).
 *
 * El flujo single-product de UT-25/UT-29 queda deprecado pero sigue
 * disponible en `AjusteForm` hasta la limpieza posterior (Fase 11).
 */
export default async function Page() {
  const usuario = await requerirAccesoPagina("inventario:gestionar");
  const [productos] = await Promise.all([
    getProductoOpciones()
  ]);

  // Costo promedio por producto (CA 1 del HU).
  const costos = await getCostosPromedio(productos.map((p) => p.id_producto));

  const productosAjuste: ProductoAjuste[] = productos.map((p) => {
    const resumen = costos.get(p.id_producto);
    return {
      id_producto: p.id_producto,
      nombre: p.nombre,
      capacidad: p.capacidad,
      stock_teorico: p.stock_actual,
      costo_unitario: resumen?.costo ?? null,
      proveedores_count: resumen?.proveedores ?? 0,
    };
  });

  return (
    <>
      <PageHeader
        title="Nuevo ajuste especial"
        subtitle={`Ajustes especiales / Nuevo registro · Usuario actual: ${usuario.nombre}`}
        action={
          <LinkButton href="/ajustes" variant="secondary">
            <ArrowLeft className="size-4" /> Volver al listado
          </LinkButton>
        }
      />
      <AjusteEspecialForm productos={productosAjuste} usuario={usuario.nombre} />
    </>
  );
}