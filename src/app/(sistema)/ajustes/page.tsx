import type { Metadata } from "next";
import { Plus, ClipboardCheck } from "lucide-react";
import { getAjustes } from "@/lib/ajustes";
import { cn, formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { AjustesTable } from "@/components/inventario/ajustes-table";

export const metadata: Metadata = { title: "Ajustes de inventario" };

// UT-32 / UT-37 / UT-35: historial de ajustes.
//   - UT-32/37: stock anterior, diferencia y stock resultante por línea.
//   - UT-35: agrega documento, costo, impacto por línea e impacto neto
//     agregado del historial (solo cuando hay datos nuevos).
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
          Cuando ajustes el stock contra un conteo físico, aparecerá aquí con
          el stock anterior, la diferencia y el stock resultante.
        </EmptyState>
      </>
    );
  }

  const faltantes = ajustes
    .filter((a) => a.diferencia < 0)
    .reduce((s, a) => s - a.diferencia, 0);
  const sobrantes = ajustes
    .filter((a) => a.diferencia > 0)
    .reduce((s, a) => s + a.diferencia, 0);

  // UT-35 · Impacto financiero neto agregado.
  // Solo se muestra cuando existe al menos una fila con `impacto` registrado
  // (es decir, al menos un ajuste del nuevo flujo). Un historial compuesto
  // únicamente por ajustes single-product muestra los 3 KPIs originales.
  const conImpacto = ajustes.filter((a) => a.impacto !== null);
  const impactoNeto = conImpacto.reduce((s, a) => s + (a.impacto ?? 0), 0);
  const mostrarImpacto = conImpacto.length > 0;

  const resumen = [
    { label: "Ajustes registrados", valor: String(ajustes.length) },
    {
      label: "Unidades faltantes",
      valor: String(faltantes),
      nota: "Había menos de lo registrado",
    },
    {
      label: "Unidades sobrantes",
      valor: String(sobrantes),
      nota: "Había más de lo registrado",
    },
    ...(mostrarImpacto
      ? [
          {
            label: "Impacto financiero neto",
            valor: `${impactoNeto > 0 ? "+" : impactoNeto < 0 ? "−" : ""}${formatSoles(
              Math.abs(impactoNeto),
            )}`,
            nota: `${conImpacto.length} ${
              conImpacto.length === 1
                ? "ajuste con costo"
                : "ajustes con costo"
            }`,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Ajustes de inventario"
        subtitle="Historial de correcciones de stock por conteo físico"
        action={nuevo}
      />
      <div
        className={cn(
          "mb-6 grid gap-4",
          resumen.length === 4
            ? "sm:grid-cols-2 xl:grid-cols-4"
            : "sm:grid-cols-3",
        )}
      >
        {resumen.map((r) => (
          <Card key={r.label} className="p-5">
            <p className="text-xs font-medium tracking-wide text-muted uppercase">
              {r.label}
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900">
              {r.valor}
            </p>
            {r.nota && <p className="mt-1 text-xs text-muted">{r.nota}</p>}
          </Card>
        ))}
      </div>
      <AjustesTable ajustes={ajustes} />
    </>
  );
}