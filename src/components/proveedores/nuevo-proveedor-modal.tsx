"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ProveedorForm } from "./proveedor-form";

export function NuevoProveedorModal() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  if (!abierto) {
    return (
      <Button type="button" onClick={() => setAbierto(true)}>
        <Plus className="size-4" /> Nuevo proveedor
      </Button>
    );
  }

  return (
    <>
      <Button type="button" onClick={() => setAbierto(true)}>
        <Plus className="size-4" /> Nuevo proveedor
      </Button>
      <Modal titulo="Nuevo proveedor" onClose={() => setAbierto(false)} maxAncho="max-w-4xl">
        <ProveedorForm
          onCancel={() => setAbierto(false)}
          onGuardado={() => {
            setAbierto(false);
            router.refresh();
          }}
        />
      </Modal>
    </>
  );
}
