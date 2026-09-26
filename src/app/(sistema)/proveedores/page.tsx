import type { Metadata } from "next";
import { Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Proveedores" };

export default function Page() {
  return (
    <>
      <PageHeader title="Proveedores" />
      <EmptyState icon={<Truck className="size-5" />} title="Módulo en construcción">
        Pendiente: UT-23, UT-26, UT-27, UT-20 y UT-28 (Should Have).
      </EmptyState>
    </>
  );
}
