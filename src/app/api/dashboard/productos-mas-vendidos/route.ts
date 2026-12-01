/**
 * UT-247: top de productos más vendidos en un periodo, para el dashboard.
 *
 *   GET /api/dashboard/productos-mas-vendidos?desde&hasta&limite=10
 *
 * Solo lectura. La RPC `ventas_por_producto` es SECURITY INVOKER y valida
 * que el usuario sea administrador activo vía `es_administrador()`, por lo
 * que aquí usamos `clienteSesionBackend()` (conserva el JWT).
 *
 * Los mensajes de error de la RPC (RAISE EXCEPTION) están redactados para el
 * usuario final y se devuelven tal cual.
 */
import { NextResponse, type NextRequest } from "next/server";
import { clienteSesionBackend } from "@/db/supabase/backend";
import { getProductosMasVendidos, validarDashboardQuery } from "@/modules/dashboard/dashboard.service";

export async function GET(request: NextRequest) {
  const query = validarDashboardQuery(request.nextUrl.searchParams);
  if (!query.ok) {
    return NextResponse.json(
      { error: query.error, detalles: query.detalles },
      { status: query.status },
    );
  }

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) {
    return NextResponse.json({ error: cliente.error }, { status: cliente.status });
  }

  const { desde, hasta, limite } = query.data;
  const res = await getProductosMasVendidos(cliente.data, desde, hasta, limite);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  return NextResponse.json({ data: res.data });
}
