"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Modal } from "@/shared/ui/modal";
import { Button } from "@/shared/ui/button";
import { UsuarioForm } from "./usuario-form";

export function NuevoUsuarioModal() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  return (
    <>
      <Button type="button" onClick={() => setAbierto(true)}>
        <Plus className="size-4" /> Nuevo usuario
      </Button>

      {abierto && (
        <Modal titulo="Nuevo usuario" onClose={() => setAbierto(false)} maxAncho="max-w-3xl">
          <UsuarioForm
            onCancel={() => setAbierto(false)}
            onGuardado={() => {
              setAbierto(false);
              router.refresh();
            }}
          />
        </Modal>
      )}
    </>
  );
}