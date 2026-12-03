// src/app/(sistema)/inventario/page.tsx
import type { Metadata } from "next";
import { requerirAccesoPagina } from "@/modules/auth/auth.queries";
import { Plus, ClipboardCheck } from "lucide-react";
import {
  getInventarioUnificado,
  getMotivosDisponibles,
} from "@/modules/inventario/inventario.service";
import { PageHeader } from "@/shared/ui/page-header";
import { LinkButton } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { InventarioTable } from "@/modules/inventario/components/inventario-table";

export const metadata: Metadata = { title: "Inventario" };

/**
 * Unificación de Mermas y Ajustes → módulo "Inventario" (HU).
 *
 * Esta página es un Server Component que:
 *   1. Carga en paralelo mermas y ajustes (ya normalizados por
 *      `getInventarioUnificado()`).
 *   2. Cuenta los registros de cada tipo para el subtítulo de la cabecera.
 *   3. Carga el usuario actual para pasarlo a la tabla (UT-43: metadatos PDF).
 *   4. Renderiza la tabla combinada con filtros sincronizados a la URL.
 *
 * Decisiones aplicadas:
 *   - Solo unificación de UI, no de BD (D1).
 *   - Dos botones en la cabecera: "+ Registrar ajuste" (primario) y
 *     "+ Registrar merma" (secundario) (D5).
 *   - Sin tarjetas de indicadores: el bloque doble de KPIs de mermas y
 *     ajustes (D6) se retiró para dejar la pantalla centrada en el listado.
 *     Los conteos por tipo siguen visibles en el subtítulo, y el impacto
 *     financiero por línea se sigue viendo en la columna "Impacto".
 *   - Motivos unificados para el filtro (D7).
 *   - El usuario se pasa como prop para que el PDF incluya los metadatos
 *     en la cabecera (D11, UT-43).
 */
export default async function InventarioPage() {
  const usuario = await requerirAccesoPagina("inventario:gestionar");
  const [filas] = await Promise.all([
    getInventarioUnificado()  
  ]);

  const motivosDisponibles = getMotivosDisponibles(filas);

  // Conteos por tipo: solo alimentan el subtítulo de la cabecera.
  const mermasRegistradas = filas.filter((f) => f.tipo === "merma").length;
  const ajustesRegistrados = filas.filter((f) => f.tipo === "ajuste").length;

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