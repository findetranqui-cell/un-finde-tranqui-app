import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { clienteSesionBackend } from "@/lib/supabase/backend";
import {
  candidatosDePrueba,
  depurarCandidatoDePrueba,
  depurarRegistro,
  getCandidatosLimpieza,
  migracionPendiente,
} from "@/lib/limpieza-registros";
import type { TipoRegistroLimpieza } from "@/lib/types";

const tipos: TipoRegistroLimpieza[] = ["producto", "proveedor"];
function esTipo(value: unknown): value is TipoRegistroLimpieza {
  return typeof value === "string" && tipos.includes(value as TipoRegistroLimpieza);
}
function idValido(value: unknown) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}
function revalidar() {
  revalidatePath("/productos");
  revalidatePath("/proveedores");
  revalidatePath("/dashboard");
  revalidatePath("/entradas/nueva");
  revalidatePath("/ventas/nueva");
}

export async function GET(request: NextRequest) {
  const tipoParam = request.nextUrl.searchParams.get("tipo");
  if (tipoParam && !esTipo(tipoParam)) return NextResponse.json({ error: "Tipo de registro inválido" }, { status: 400 });
  if (!supabaseConfigurado) return NextResponse.json({ data: [] });
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });
  const resultado = await getCandidatosLimpieza(cliente.data, tipoParam as TipoRegistroLimpieza | undefined);
  if (!resultado.ok) {
    if (process.env.NODE_ENV !== "production" && migracionPendiente(resultado.error)) {
      return NextResponse.json({ data: candidatosDePrueba(tipoParam as TipoRegistroLimpieza | undefined), meses: 2, modoPrueba: true });
    }
    return NextResponse.json({ error: resultado.error.replace("MIGRACION_PENDIENTE: ", "La migración de limpieza aún no está aplicada: ") }, { status: resultado.status });
  }
  return NextResponse.json({ data: resultado.data, meses: 2 });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 }); }
  const input = body as { tipo?: unknown; id_registro?: unknown; motivo?: unknown };
  if (!esTipo(input.tipo)) return NextResponse.json({ error: "Tipo de registro inválido" }, { status: 400 });
  const id = idValido(input.id_registro);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  const motivo = typeof input.motivo === "string" ? input.motivo.trim() : "";
  if (motivo.length < 5 || motivo.length > 255) return NextResponse.json({ error: "Indica un motivo de al menos 5 caracteres" }, { status: 400 });
  if (!supabaseConfigurado) return NextResponse.json({ data: { id_registro: id, tipo: input.tipo }, mensaje: "Depuración simulada" });
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });
  const resultado = await depurarRegistro(cliente.data, input.tipo, id, motivo);
  if (!resultado.ok) {
    if (process.env.NODE_ENV !== "production" && migracionPendiente(resultado.error) && depurarCandidatoDePrueba(input.tipo, id)) {
      return NextResponse.json({ data: { id_registro: id, tipo: input.tipo }, mensaje: "Registro de prueba ocultado correctamente", modoPrueba: true });
    }
    return NextResponse.json({ error: resultado.error.replace("MIGRACION_PENDIENTE: ", "La migración de limpieza aún no está aplicada: ") }, { status: resultado.status });
  }
  revalidar();
  return NextResponse.json({ data: resultado.data, mensaje: "Registro ocultado correctamente" });
}
