/**
 * Endpoint de proveedores.
 *   GET  /api/proveedores  → todos los proveedores con su conteo de productos
 *   POST /api/proveedores  → registra un proveedor
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteBackend, crearProveedor, getProveedoresTodos, validarProveedor } from "@/modules/proveedores/proveedores.service";

export async function GET() {
  try {
    const proveedores = await getProveedoresTodos();
    return NextResponse.json({ data: proveedores });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarProveedor(body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Proveedor registrado (modo prueba, no se guardó)" }, { status: 201 });
  }

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await crearProveedor(cliente.data, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/proveedores");
  revalidatePath("/productos");
  return NextResponse.json({ data: res.data, mensaje: "Proveedor registrado correctamente" }, { status: 201 });
}
