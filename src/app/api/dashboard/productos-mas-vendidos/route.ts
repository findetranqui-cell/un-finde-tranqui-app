/**
 * UT-247: top de productos más vendidos en un periodo, para el dashboard.
 *
 *   GET /api/dashboard/productos-mas-vendidos?desde&hasta&limite=10
 *
 * Solo lectura. Exige permiso `dashboard:ver` mediante `requerirPermiso()`,
 * que conserva el JWT de sesión para la RPC `ventas_por_producto` (SECURITY INVOKER).
 *
 * Los mensajes de error de la RPC (RAISE EXCEPTION) están redactados para el
 * usuario final y se devuelven tal cual.
 */
import { NextResponse, type NextRequest } from "next/server";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { getProductosMasVendidos, validarDashboardQuery } from "@/modules/dashboard/dashboard.service";

export async function GET(request: NextRequest) {
  const query = validarDashboardQuery(request.nextUrl.searchParams);
  if (!query.ok) {
    return NextResponse.json(
      { error: query.error, detalles: query.detalles },
      { status: query.status },
    );
  }

  const auth = await requerirPermiso("dashboard:ver");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { desde, hasta, limite } = query.data;
  const res = await getProductosMasVendidos(auth.data.supabase, desde, hasta, limite);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  return NextResponse.json({ data: res.data });
}
