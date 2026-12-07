import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirAlgunPermiso, requerirPermiso } from "@/modules/auth/auth.guard";
import { tienePermiso } from "@/modules/auth/permisos";
import { getVenta } from "@/modules/ventas/ventas.queries";
import { anularVenta, validarAnulacion } from "@/modules/ventas/ventas.service";

function idValido(v: string) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/ventas/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  if (supabaseConfigurado) {
    const auth = await requerirPermiso("ventas:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const venta = await getVenta(id);
    if (!venta) return NextResponse.json({ error: "La venta no existe" }, { status: 404 });
    return NextResponse.json({ data: venta });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PUT() {
  return NextResponse.json(
    {
      error:
        "Las ventas registradas no se pueden modificar. Anula la venta y registra una nueva.",
    },
    { status: 405, headers: { Allow: "GET, PATCH" } },
  );
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/ventas/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarAnulacion(body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: { id_venta: id }, mensaje: "Venta anulada (modo prueba)" });
  }

  const auth = await requerirAlgunPermiso(["ventas:anular_propias", "ventas:anular_todas"]);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  // Si no tiene permiso para anular cualquier venta, solo puede anular las suyas.
  if (!tienePermiso(auth.data.usuario.rol, "ventas:anular_todas")) {
    const venta = await getVenta(id);
    if (!venta) return NextResponse.json({ error: "La venta no existe" }, { status: 404 });
    if (venta.id_usuario !== auth.data.usuario.id_usuario) {
      return NextResponse.json(
        { error: "Solo puedes anular tus propias ventas" },
        { status: 403 },
      );
    }
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const estacion = request.headers.get("x-estacion") ?? "POS-CAJA-01";

  const res = await anularVenta(auth.data.supabase, id, validado.data.motivo, { ip, estacion });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/ventas");
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  return NextResponse.json({ data: res.data, mensaje: "Venta anulada correctamente" });
}