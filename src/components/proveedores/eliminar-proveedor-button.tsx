"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export function EliminarProveedorButton({
    id,
    nombre,
    productos,
}: {
    id: number;
    nombre: string;
    productos: number; // viene de getProveedoresTodos()
}) {
    const router = useRouter();
    const [eliminando, setEliminando] = useState(false);

    async function eliminar() {
        if (productos > 0) {
            toast.warning(`No se puede eliminar: "${nombre}" tiene ${productos} producto(s) asociados. Puedes desactivarlo.`);
            return;
        }
        if (!window.confirm(`¿Eliminar al proveedor "${nombre}"? Esta acción no se puede deshacer.`)) return;

        setEliminando(true);
        try {
            const res = await fetch(`/api/proveedores/${id}`, { method: "DELETE" });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                toast.error(json.error ?? `Error ${res.status} al eliminar el proveedor`);
                return;
            }
            toast.success(json.mensaje ?? "Proveedor eliminado");
            router.refresh();
        } catch {
            toast.error("No se pudo conectar con el servidor");
        } finally {
            setEliminando(false);
        }
    }

    return (
        <button
            type="button"
            onClick={eliminar}
            disabled={eliminando}
            className="text-danger hover:underline disabled:opacity-50"
        >
            {eliminando ? "…" : "Eliminar"}
        </button>
    );
}