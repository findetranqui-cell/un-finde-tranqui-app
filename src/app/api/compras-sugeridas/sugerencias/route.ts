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
 * Ambos modos exigen sesión de administrador; las RPC validan el rol y el
 * periodo. Los mensajes de error de PostgreSQL (RAISE EXCEPTION) se devuelven
 * tal cual porque están redactados para el usuario final.
 *
 * Se usa `clienteSesionBackend()` y no `clienteBackend()` porque las RPC son
 * SECURITY INVOKER: el helper es_administrador() depende de auth.uid().
 */
import { NextResponse, type NextRequest } from "next/server";
import { clienteSesionBackend } from "@/db/supabase/backend";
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

  // 2) La petición debe venir de una sesión válida.
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) {
    return NextResponse.json({ error: cliente.error }, { status: cliente.status });
  }

  const { desde, hasta, id_proveedor } = periodo.data;

  // 3) Dos modos: sin id_proveedor → proveedores candidatos; con id → productos.
  if (id_proveedor !== undefined) {
    const res = await getSugerencias(cliente.data, desde, hasta, id_proveedor);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ data: res.data });
  }

  const res = await getProveedoresConSugerencias(cliente.data, desde, hasta);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ data: res.data });
}
