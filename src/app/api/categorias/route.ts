/**
 *
 *   GET /api/categorias                → todas las categorías
 *   GET /api/categorias?estado=activo  → solo las activas
 *
 */
import { NextResponse, type NextRequest } from "next/server";
import { getCategorias } from "@/lib/data";

export async function GET(request: NextRequest) {
  try {
    const soloActivas = request.nextUrl.searchParams.get("estado") === "activo";
    const categorias = await getCategorias();
    return NextResponse.json({
      data: soloActivas ? categorias.filter((c) => c.estado === "activo") : categorias,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
