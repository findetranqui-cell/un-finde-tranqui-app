import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteSesionBackend } from "@/db/supabase/backend";
import {
  candidatosDePrueba,
  depurarCandidatoDePrueba,
  depurarRegistro,
  getCandidatosLimpieza,
  migracionPendiente,
} from "@/modules/limpieza-registros/limpieza-registros.service";
import type { TipoRegistroLimpieza } from "@/modules/limpieza-registros/limpieza-registros.types";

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
  const input = body as { tipo?: unknown; id_registro?: unknown; ids_registro?: unknown };
  if (!esTipo(input.tipo)) return NextResponse.json({ error: "Tipo de registro inválido" }, { status: 400 });
  const valores = Array.isArray(input.ids_registro) ? input.ids_registro : [input.id_registro];
  const ids = valores.map(idValido).filter((id): id is number => id !== null);
  if (ids.length === 0 || ids.length !== valores.length) return NextResponse.json({ error: "Selecciona al menos un registro válido" }, { status: 400 });
  // El motivo es técnico y uniforme: el usuario ya confirmó explícitamente
  // la eliminación desde el panel general.
  const motivo = "Depuración de registros antiguos";
  if (!supabaseConfigurado) return NextResponse.json({ cantidad: ids.length, mensaje: `${ids.length} registros eliminados (modo prueba)` });
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });
  let cantidad = 0;
  for (const id of ids) {
    const resultado = await depurarRegistro(cliente.data, input.tipo, id, motivo);
    if (!resultado.ok) {
      if (process.env.NODE_ENV !== "production" && migracionPendiente(resultado.error) && depurarCandidatoDePrueba(input.tipo, id)) {
        cantidad += 1;
        continue;
      }
      return NextResponse.json({ error: resultado.error.replace("MIGRACION_PENDIENTE: ", "La migración de limpieza aún no está aplicada: ") }, { status: resultado.status });
    }
    cantidad += 1;
  }
  revalidar();
  return NextResponse.json({ cantidad, mensaje: `${cantidad} ${input.tipo === "producto" ? "productos" : "proveedores"} eliminados correctamente` });
}
