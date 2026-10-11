"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function AnularEntradaButton({ id }: { id: number }) {
  const router = useRouter();
  async function anular() {
    if (!window.confirm("La compra no se borrará: se crearán movimientos inversos y se conservará la auditoría. ¿Continuar?")) return;
    const motivo = window.prompt("Indica el motivo de anulación:");
    if (!motivo || motivo.trim().length < 5) {
      toast.error("Indica un motivo de al menos 5 caracteres");
      return;
    }
    const res = await fetch(`/api/entradas/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error ?? "No se pudo anular la compra");
      return;
    }
    toast.success("Compra anulada y stock revertido");
    router.refresh();
  }
  return <Button variant="danger" onClick={anular}>Anular compra</Button>;
}
