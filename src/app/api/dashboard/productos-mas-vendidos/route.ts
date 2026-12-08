/**
 * UT-247: top de productos más vendidos en un periodo, para el dashboard.
 *
 *   GET /api/dashboard/productos-mas-vendidos?desde&hasta&limite=10
 *
 * Ajuste de roles: exige `dashboard:completo` (solo administradores). El
 * vendedor y el almacenero tienen `dashboard:ver` para sus variantes del
 * panel, pero este ranking pertenece al panel del dueño. La RPC
 * `ventas_por_producto` también lo revalida (es_administrador); este guard
 * responde 403 limpio antes de llegar a la BD.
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

  const auth = await requerirPermiso("dashboard:completo");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { desde, hasta, limite } = query.data;
  const res = await getProductosMasVendidos(auth.data.supabase, desde, hasta, limite);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ data: res.data });
}