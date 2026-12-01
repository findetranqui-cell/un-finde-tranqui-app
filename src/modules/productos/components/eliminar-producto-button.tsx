"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MOTIVOS_BAJA_PRODUCTO } from "@/modules/productos/productos.schema";
import { Button } from "@/shared/ui/button";
import { MotivoModal } from "@/shared/components/motivo-modal";

/**
 * UT-357: presenta la eliminación al usuario, pero en el backend realiza un
 * soft delete mediante el estado irreversible `fuera_de_uso`.
 */
export function EliminarProductoButton({
  idProducto,
  nombre,
  onSuccess,
}: {
  idProducto: number;
  nombre: string;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  async function confirmar(motivo: string) {
    const respuesta = await fetch(`/api/productos/${idProducto}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const json: { error?: string; mensaje?: string } = await respuesta
      .json()
      .catch(() => ({}));

    if (!respuesta.ok) {
      throw new Error(json.error ?? "No se pudo eliminar el producto");
    }

    toast.success(json.mensaje ?? "Producto eliminado correctamente", {
      description: "Se ocultó del sistema y se conservó en los documentos históricos.",
    });
    if (onSuccess) onSuccess();
    else {
      router.push("/productos");
      router.refresh();
    }
  }

  return (
    <>
      <Button variant="danger" onClick={() => setAbierto(true)}>
        <Trash2 className="size-4" /> Eliminar producto
      </Button>

      {abierto && (
        <MotivoModal
          titulo="Eliminar producto"
          descripcion={
            <div className="space-y-2">
              <p>
                Producto: <strong>{nombre}</strong>
              </p>
              <p>
                El producto desaparecerá de las pantallas operativas y ya no podrá
                utilizarse en nuevas compras o ventas. Sus documentos históricos se
                conservarán.
              </p>
              <p className="font-medium text-red-700">
                Esta acción no se puede deshacer desde el sistema.
              </p>
            </div>
          }
          motivos={MOTIVOS_BAJA_PRODUCTO}
          etiquetaMotivo="Motivo de la eliminación"
          textoConfirmar="Eliminar producto"
          tonoBoton="danger"
          onConfirmar={confirmar}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}
