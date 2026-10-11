"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { CategoriaForm } from "./categoria-form";

export function NuevaCategoriaModal() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  if (!abierto) {
    return (
      <Button type="button" onClick={() => setAbierto(true)}>
        <Plus className="size-4" /> Nueva categoría
      </Button>
    );
  }

  return (
    <>
      <Button type="button" onClick={() => setAbierto(true)}>
        <Plus className="size-4" /> Nueva categoría
      </Button>
      <Modal titulo="Nueva categoría" onClose={() => setAbierto(false)} maxAncho="max-w-3xl">
        <CategoriaForm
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
