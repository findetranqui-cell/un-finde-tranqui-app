import type { Metadata } from "next";
import { Plus, ClipboardCheck } from "lucide-react";
import { getAjustes } from "@/lib/ajustes";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { AjustesTable } from "@/components/inventario/ajustes-table";

export const metadata: Metadata = { title: "Ajustes de inventario" };

// UT-32 / UT-37: historial de ajustes (stock anterior, diferencia y stock resultante)
export default async function AjustesPage() {
  const ajustes = await getAjustes();

  const nuevo = (
    <LinkButton href="/ajustes/nuevo">
      <Plus className="size-4" /> Nuevo ajuste
    </LinkButton>
  );

  if (ajustes.length === 0) {
    return (
      <>
        <PageHeader title="Ajustes de inventario" action={nuevo} />
        <EmptyState
          icon={<ClipboardCheck className="size-5" />}
          title="Aún no hay ajustes registrados"
          action={<LinkButton href="/ajustes/nuevo">Nuevo ajuste</LinkButton>}
        >
          Cuando ajustes el stock contra un conteo físico, aparecerá aquí con el stock anterior, la diferencia y el stock
          resultante.
        </EmptyState>
      </>
    );
  }

  const faltantes = ajustes.filter((a) => a.diferencia < 0).reduce((s, a) => s - a.diferencia, 0);
  const sobrantes = ajustes.filter((a) => a.diferencia > 0).reduce((s, a) => s + a.diferencia, 0);
  const resumen = [
    { label: "Ajustes registrados", valor: String(ajustes.length) },
    { label: "Unidades faltantes", valor: String(faltantes), nota: "Había menos de lo registrado" },
    { label: "Unidades sobrantes", valor: String(sobrantes), nota: "Había más de lo registrado" },
  ];

  return (
    <>
      <PageHeader title="Ajustes de inventario" subtitle="Historial de correcciones de stock por conteo físico" action={nuevo} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {resumen.map((r) => (
          <Card key={r.label} className="p-5">
            <p className="text-xs font-medium tracking-wide text-muted uppercase">{r.label}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900">{r.valor}</p>
            {r.nota && <p className="mt-1 text-xs text-muted">{r.nota}</p>}
          </Card>
        ))}
      </div>
      <AjustesTable ajustes={ajustes} />
    </>
  );
}
