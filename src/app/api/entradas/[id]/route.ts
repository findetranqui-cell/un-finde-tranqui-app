import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getEntrada } from "@/modules/entradas/entradas.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirAlgunPermiso, requerirPermiso } from "@/modules/auth/auth.guard";
import { tienePermiso } from "@/modules/auth/permisos";
import { anularEntrada } from "@/modules/entradas/entradas.service";

type Contexto = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: Contexto) {
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("compras:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "El id de entrada no es válido" }, { status: 400 });
  }
  try {
    const entrada = await getEntrada(id);
    return entrada
      ? NextResponse.json({ data: entrada })
      : NextResponse.json({ error: "La entrada no existe" }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: Contexto) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "El id de entrada no es válido" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }
  const motivo =
    typeof body === "object" && body !== null && "motivo" in body
      ? String((body as { motivo?: unknown }).motivo ?? "")
      : "";
  if (motivo.trim().length < 5) {
    return NextResponse.json(
      { error: "Indica un motivo de anulación de al menos 5 caracteres" },
      { status: 400 },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ error: "Supabase no está configurado" }, { status: 503 });
  }

  // Ajuste de roles: permiso granular, espejo de PATCH /api/ventas/:id.
  const auth = await requerirAlgunPermiso(["compras:anular_propias", "compras:anular_todas"]);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  // Sin permiso para anular cualquier compra, solo puede anular las suyas.
  // La RPC anular_entrada (20261208000000) revalida la propiedad: esta es la
  // barrera HTTP para responder 403 limpio antes de tocar la BD.
  if (!tienePermiso(auth.data.usuario.rol, "compras:anular_todas")) {
    const entrada = await getEntrada(id);
    if (!entrada) {
      return NextResponse.json({ error: "La entrada no existe" }, { status: 404 });
    }
    if (entrada.id_usuario !== auth.data.usuario.id_usuario) {
      return NextResponse.json(
        { error: "Solo puedes anular tus propias compras" },
        { status: 403 },
      );
    }
  }

  const resultado = await anularEntrada(auth.data.supabase, id, motivo);
  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status });
  }

  revalidatePath("/entradas");
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: resultado.data, mensaje: "Compra anulada y stock revertido" });
}