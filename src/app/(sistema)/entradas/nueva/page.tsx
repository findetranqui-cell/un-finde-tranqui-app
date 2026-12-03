import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { ArrowLeft } from "lucide-react";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { getProveedores } from "@/modules/proveedores/proveedores.queries";
import { getProductoOpciones } from "@/modules/productos/productos.opciones";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { EntradaForm } from "@/modules/entradas/components/entrada-form";

export const metadata: Metadata = { title: "Registrar compra" };

type Props = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function numeroPositivo(value: string | string[] | undefined, entero = false) {
  const raw = Array.isArray(value) ? value[0] : value;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return entero ? Math.floor(n) : n;
}

type CompraInicialItem = {
  idProducto: number;
  cantidad?: number;
  precioCompra?: number;
};

function comprasIniciales(value: string | string[] | undefined): CompraInicialItem[] {
  const valores = Array.isArray(value) ? value : value ? [value] : [];
  return valores.flatMap((item) => {
    const [idRaw, cantidadRaw, precioRaw] = item.split(":");
    const idProducto = numeroPositivo(idRaw, true);
    if (!idProducto) return [];
    const cantidad = numeroPositivo(cantidadRaw, true);
    const precioCompra = numeroPositivo(precioRaw);
    return [{ idProducto, cantidad, precioCompra }];
  });
}

export default async function NuevaEntradaPage({ searchParams }: Props) {
  const usuario = await requerirAccesoPagina("compras:gestionar");
  const params = (await searchParams) ?? {};
  const itemsIniciales = comprasIniciales(params.item);
  const idProducto = numeroPositivo(params.producto, true);
  const idProveedor = numeroPositivo(params.proveedor, true);
  const cantidad = numeroPositivo(params.cantidad, true);
  const precioCompra = numeroPositivo(params.precio_compra);
  const compraInicial = itemsIniciales.length > 0
    ? { items: itemsIniciales, idProveedor }
    : idProducto
      ? { idProducto, idProveedor, cantidad, precioCompra }
      : undefined;
  const [categorias, proveedores, productos] = await Promise.all([
    getCategorias(),
    getProveedores(),
    getProductoOpciones()
  ]);
  return (
    <>
      <PageHeader
        title="Registrar compra"
        subtitle="Compras / Nueva entrada al almacén"
        action={<LinkButton href="/entradas" variant="secondary"><ArrowLeft className="size-4" /> Volver al historial</LinkButton>}
      />
      {productos.length === 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Todavía no hay productos en el catálogo. Puedes crear el primero desde el botón «Crear producto nuevo» dentro de la línea de compra.
        </div>
      )}
      <EntradaForm
        categorias={categorias}
        proveedores={proveedores}
        productos={productos}
        usuario={usuario.nombre}
        compraInicial={compraInicial}
      />
    </>
  );
}
