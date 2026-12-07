/**
 * UT-247: sugerencias de compra según productos más vendidos.
 *
 *   GET /api/compras-sugeridas/sugerencias?desde&hasta
 *     → proveedores activos que surten al menos un producto bajo mínimo con
 *       ventas en el periodo. Cada fila incluye `productos_count` para que el
 *       frontend pueda preseleccionar el proveedor más relevante.
 *
 *   GET /api/compras-sugeridas/sugerencias?desde&hasta&id_proveedor=N
 *     → productos de ESE proveedor con stock ≤ mínimo y ventas en el periodo,
 *       ordenados por cantidad vendida desc. Incluye la cantidad sugerida
 *       ya calculada con GREATEST(mínimo - actual + vendida, 1) y el precio
 *       de compra de referencia.
 *
 * Ambos modos exigen sesión con permiso `compras:ver`; las RPC validan el rol y el
 * periodo. Los mensajes de error de PostgreSQL (RAISE EXCEPTION) se devuelven
 * tal cual porque están redactados para el usuario final.
 */
import { NextResponse, type NextRequest } from "next/server";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import {
  getProveedoresConSugerencias,
  getSugerencias,
  validarPeriodo,
} from "@/modules/compras-sugeridas/compras-sugeridas.service";

export async function GET(request: NextRequest) {
  // 1) Validar query params (formato YYYY-MM-DD, no futuras, rango coherente).
  const periodo = validarPeriodo(request.nextUrl.searchParams);
  if (!periodo.ok) {
    return NextResponse.json(
      { error: periodo.error, detalles: periodo.detalles },
      { status: periodo.status },
    );
  }

  // 2) La petición debe venir de una sesión válida con permiso de compras.
  const auth = await requerirPermiso("compras:ver");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { desde, hasta, id_proveedor } = periodo.data;

  // 3) Dos modos: sin id_proveedor → proveedores candidatos; con id → productos.
  if (id_proveedor !== undefined) {
    const res = await getSugerencias(auth.data.supabase, desde, hasta, id_proveedor);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ data: res.data });
  }

  const res = await getProveedoresConSugerencias(auth.data.supabase, desde, hasta);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ data: res.data });
}
