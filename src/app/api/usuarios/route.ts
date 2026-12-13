import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { esRolValido } from "@/modules/auth/permisos";
import { verificarCorreo } from "@/integrations/email";
import { getUsuarios } from "@/modules/usuarios/usuarios.queries";
import {
  crearUsuario,
  validarCrearUsuario,
} from "@/modules/usuarios/usuarios.service";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const estado = params.get("estado");
  const rol = params.get("rol");

  if (estado !== null && estado !== "activo" && estado !== "inactivo") {
    return NextResponse.json(
      { error: "El estado debe ser activo o inactivo" },
      { status: 400 },
    );
  }
  if (rol !== null && !esRolValido(rol)) {
    return NextResponse.json({ error: "El rol indicado no es válido" }, { status: 400 });
  }

  if (supabaseConfigurado) {
    const auth = await requerirPermiso("usuarios:gestionar");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const usuarios = await getUsuarios();
    const filtrados = usuarios.filter(
      (u) => (!estado || u.estado === estado) && (!rol || u.rol === rol),
    );
    return NextResponse.json({ data: filtrados });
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

  const validado = validarCrearUsuario(body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json(
      { data: null, mensaje: "Usuario registrado (modo prueba, no se guardó)" },
      { status: 201 },
    );
  }

  const auth = await requerirPermiso("usuarios:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  // Solo se registran correos que existen de verdad (dominio con MX y casilla válida).
  const correo = await verificarCorreo(validado.data.email);
  if (!correo.valido) {
    return NextResponse.json(
      { error: correo.motivo, detalles: [{ campo: "email", mensaje: correo.motivo }] },
      { status: 400 },
    );
  }

  const res = await crearUsuario(validado.data, auth.data.usuario.id_usuario);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/usuarios");
  return NextResponse.json(
    { data: res.data, mensaje: "Usuario registrado correctamente" },
    { status: 201 },
  );
}