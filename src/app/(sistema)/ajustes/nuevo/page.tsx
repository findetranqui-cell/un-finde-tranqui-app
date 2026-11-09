import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getUsuarioActual } from "@/lib/data";
import { getProductoOpciones } from "@/lib/opciones";
import { getCostosVigentes } from "@/lib/ajustes";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { AjusteEspecialForm } from "@/components/inventario/ajuste-especial-form";
import type { ProductoAjuste } from "@/components/inventario/producto-autocomplete";

export const metadata: Metadata = { title: "Nuevo ajuste especial" };

/**
 * UT-35 · Ajuste de inventario contra stock físico (multiproducto).
 *
 * Esta página es server-only y no escribe nada: carga en el servidor los
 * productos activos con su stock teórico (`stock_actual`) y su costo vigente
 * (último `producto_proveedor.precio_compra`), y delega toda la interacción
 * al componente cliente `AjusteEspecialForm`.
 *
 * El enriquecimiento con `costo_unitario` (CA 1) se hace aquí y no en el
 * cliente para que el formulario no tenga que hacer una segunda llamada a
 * `/api/...` al montarse. `getCostosVigentes()` corre en una sola query por
 * lote y devuelve un Map vacío si la tabla no existe (entorno sin seed).
 *
 * El flujo single-product de UT-25/UT-29 queda deprecado pero sigue
 * disponible en `AjusteForm` hasta la limpieza posterior (Fase 11).
 */
export default async function Page() {
  const [productos, usuario] = await Promise.all([
    getProductoOpciones(),
    getUsuarioActual(),
  ]);

  // Costo vigente por producto (CA 1 del HU).
  const costos = await getCostosVigentes(productos.map((p) => p.id_producto));

  const productosAjuste: ProductoAjuste[] = productos.map((p) => ({
    id_producto: p.id_producto,
    nombre: p.nombre,
    capacidad: p.capacidad,
    stock_teorico: p.stock_actual,
    costo_unitario: costos.get(p.id_producto) ?? null,
  }));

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
      <AjusteEspecialForm
        productos={productosAjuste}
        usuario={usuario.nombre}
      />
    </>
  );
}