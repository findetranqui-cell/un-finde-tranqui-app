import type { Metadata } from "next";
import { Plus, PackageX } from "lucide-react";
import { getMermas } from "@/lib/mermas";
import { formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { MermasTable } from "@/components/inventario/mermas-table";

export const metadata: Metadata = { title: "Mermas" };

// UT-33: historial de mermas
export default async function MermasPage() {
  const mermas = await getMermas();
  const unidades = mermas.reduce((s, m) => s + m.cantidad, 0);
  const costo = mermas.reduce((s, m) => s + m.costo_total, 0);

  const registrar = (
    <LinkButton href="/mermas/nuevo">
      <Plus className="size-4" /> Registrar merma
    </LinkButton>
  );

  if (mermas.length === 0) {
    return (
      <>
        <PageHeader title="Mermas" action={registrar} />
        <EmptyState
          icon={<PackageX className="size-5" />}
          title="Aún no hay mermas registradas"
          action={<LinkButton href="/mermas/nuevo">Registrar merma</LinkButton>}
        >
          Cuando registres una merma, aparecerá aquí con su costo y responsable.
        </EmptyState>
      </>
    );
  }

  const resumen = [
    { label: "Mermas registradas", valor: String(mermas.length) },
    { label: "Unidades perdidas", valor: String(unidades) },
    { label: "Costo total de mermas", valor: formatSoles(costo) },
  ];

  return (
    <>
      <PageHeader title="Mermas" subtitle="Historial de pérdidas de inventario" action={registrar} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {resumen.map((r) => (
          <Card key={r.label} className="p-5">
            <p className="text-xs font-medium tracking-wide text-muted uppercase">{r.label}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900">{r.valor}</p>
          </Card>
        ))}
      </div>
      <MermasTable mermas={mermas} />
    </>
  );
}
