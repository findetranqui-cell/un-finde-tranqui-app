// src/app/(sistema)/inventario/page.tsx
import type { Metadata } from "next";
import { Plus, ClipboardCheck, PackageX } from "lucide-react";
import {
  getInventarioUnificado,
  getMotivosDisponibles,
} from "@/lib/inventario";
import { getUsuarioActual } from "@/lib/data";
import { cn, formatSoles } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { InventarioTable } from "@/components/inventario/inventario-table";

export const metadata: Metadata = { title: "Inventario" };

/**
 * Unificación de Mermas y Ajustes → módulo "Inventario" (HU).
 *
 * Esta página es un Server Component que:
 *   1) Carga en paralelo mermas y ajustes (ya normalizados por
 *      `getInventarioUnificado()`).
 *   2) Calcula KPIs separados para cada tipo (D6: bloque doble).
 *   3) Carga el usuario actual para pasarlo a la tabla (UT-43: metadatos PDF).
 *   4) Renderiza la tabla combinada con filtros sincronizados a la URL.
 *
 * Decisiones aplicadas:
 *   - Solo unificación de UI, no de BD (D1).
 *   - Dos botones en la cabecera: "+ Registrar ajuste" (primario) y
 *     "+ Registrar merma" (secundario) (D5).
 *   - KPIs de mermas y ajustes en bloques separados (D6).
 *   - Motivos unificados para el filtro (D7).
 *   - El usuario se pasa como prop para que el PDF incluya los metadatos
 *     en la cabecera (D11, UT-43).
 */
export default async function InventarioPage() {
  const [filas, usuario] = await Promise.all([
    getInventarioUnificado(),
    getUsuarioActual(),
  ]);
  const motivosDisponibles = getMotivosDisponibles(filas);

  // Separar por tipo para calcular KPIs independientes (D6)
  const mermas = filas.filter((f) => f.tipo === "merma");
  const ajustes = filas.filter((f) => f.tipo === "ajuste");

  // KPIs de mermas
  const mermasRegistradas = mermas.length;
  const unidadesPerdidas = mermas.reduce((s, m) => s + m.cantidad, 0);
  const costoMermas = mermas.reduce((s, m) => s + Math.abs(m.impacto), 0);

  // KPIs de ajustes
  const ajustesRegistrados = ajustes.length;
  const unidadesFaltantes = ajustes
    .filter((a) => a.impacto < 0)
    .reduce((s, a) => s + a.cantidad, 0);
  const unidadesSobrantes = ajustes
    .filter((a) => a.impacto > 0)
    .reduce((s, a) => s + a.cantidad, 0);

  // UT-35 · Impacto financiero neto agregado (solo si hay datos con costo).
  const ajustesConImpacto = ajustes.filter((a) => a.impacto !== 0);
  const impactoNeto = ajustesConImpacto.reduce((s, a) => s + a.impacto, 0);
  const mostrarImpacto = ajustesConImpacto.length > 0;

  const subtitle = `${filas.length} registros · ${mermasRegistradas} ${
    mermasRegistradas === 1 ? "merma" : "mermas"
  } · ${ajustesRegistrados} ${ajustesRegistrados === 1 ? "ajuste" : "ajustes"}`;

  const acciones = (
    <div className="flex flex-wrap items-center gap-2">
      <LinkButton href="/ajustes/nuevo">
        <Plus className="size-4" /> Registrar ajuste
      </LinkButton>
      <LinkButton href="/mermas/nuevo" variant="secondary">
        <Plus className="size-4" /> Registrar merma
      </LinkButton>
    </div>
  );

  if (filas.length === 0) {
    return (
      <>
        <PageHeader title="Inventario" subtitle={subtitle} action={acciones} />
        <EmptyState
          icon={<ClipboardCheck className="size-5" />}
          title="Aún no hay registros de inventario"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <LinkButton href="/ajustes/nuevo">Registrar ajuste</LinkButton>
              <LinkButton href="/mermas/nuevo" variant="secondary">
                Registrar merma
              </LinkButton>
            </div>
          }
        >
          Cuando registres mermas o ajustes de inventario, aparecerán aquí
          mezclados y ordenados por fecha.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Inventario" subtitle={subtitle} action={acciones} />

      {/* Bloque doble de KPIs (D6): mermas y ajustes en secciones separadas */}
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        {/* KPIs de mermas */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Mermas
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi
              label="Registradas"
              valor={String(mermasRegistradas)}
              icon={<PackageX className="size-4" />}
            />
            <Kpi
              label="Unidades perdidas"
              valor={String(unidadesPerdidas)}
              tono="danger"
            />
            <Kpi
              label="Costo total"
              valor={formatSoles(costoMermas)}
              tono="danger"
            />
          </div>
        </div>

        {/* KPIs de ajustes */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Ajustes
          </p>
          <div
            className={cn(
              "grid gap-3",
              mostrarImpacto ? "sm:grid-cols-4" : "sm:grid-cols-3",
            )}
          >
            <Kpi
              label="Registrados"
              valor={String(ajustesRegistrados)}
              icon={<ClipboardCheck className="size-4" />}
            />
            <Kpi
              label="Unidades faltantes"
              valor={String(unidadesFaltantes)}
              nota="Había menos de lo registrado"
              tono="danger"
            />
            <Kpi
              label="Unidades sobrantes"
              valor={String(unidadesSobrantes)}
              nota="Había más de lo registrado"
              tono="success"
            />
            {mostrarImpacto && (
              <Kpi
                label="Impacto financiero neto"
                valor={`${impactoNeto > 0 ? "+" : impactoNeto < 0 ? "−" : ""}${formatSoles(
                  Math.abs(impactoNeto),
                )}`}
                nota={`${ajustesConImpacto.length} ${
                  ajustesConImpacto.length === 1 ? "ajuste con costo" : "ajustes con costo"
                }`}
                tono={
                  impactoNeto > 0
                    ? "success"
                    : impactoNeto < 0
                      ? "danger"
                      : "neutral"
                }
              />
            )}
          </div>
        </div>
      </div>

      {/* UT-43: el usuario se pasa como prop para que los PDFs incluyan
          los metadatos en la cabecera (empresa + fecha/hora + usuario). */}
      <InventarioTable
        filas={filas}
        motivosDisponibles={motivosDisponibles}
        usuario={usuario.nombre}
      />
    </>
  );
}

/** Tarjeta KPI compacta reutilizada en el bloque doble. */
function Kpi({
  label,
  valor,
  nota,
  tono = "neutral",
  icon,
}: {
  label: string;
  valor: string;
  nota?: string;
  tono?: "neutral" | "success" | "warning" | "danger";
  icon?: React.ReactNode;
}) {
  const color = {
    neutral: "text-muted",
    success: "text-success",
    warning: "text-warning",
    danger: "text-danger",
  }[tono];

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
          {label}
        </p>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <p className="mt-1 font-mono text-xl font-semibold text-slate-900">
        {valor}
      </p>
      {nota && <p className={cn("mt-0.5 text-[11px] font-medium", color)}>{nota}</p>}
    </Card>
  );
}