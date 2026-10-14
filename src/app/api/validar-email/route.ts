import { NextResponse } from "next/server";

/** Correos temporales o de prueba que no aceptamos. */
const NO_PERMITIDOS = new Set([
    "example.com", "example.org", "test.com", "prueba.com",
    "mailinator.com", "yopmail.com", "guerrillamail.com", "10minutemail.com",
    "tempmail.com", "temp-mail.org", "trashmail.com", "sharklasers.com",
    "getnada.com", "dispostable.com", "maildrop.cc", "fakeinbox.com",
]);

/** Servidores DNS públicos por HTTPS (funcionan igual en Windows y en producción). */
const SERVIDORES_DNS = [
    "https://dns.google/resolve",
    "https://cloudflare-dns.com/dns-query",
];

type RespuestaDns = { Status: number; Answer?: { type: number; data: string }[] };

async function consultarMx(dominio: string): Promise<RespuestaDns | null> {
    for (const servidor of SERVIDORES_DNS) {
        try {
            const res = await fetch(`${servidor}?name=${encodeURIComponent(dominio)}&type=MX`, {
                headers: { Accept: "application/dns-json" },
                cache: "no-store",
                signal: AbortSignal.timeout(4000),
            });
            if (res.ok) return (await res.json()) as RespuestaDns;
        } catch {
            // probamos con el siguiente servidor
        }
    }
    return null;
}

/**
 * GET /api/validar-email?email=ventas@empresa.com
 * Verifica que el dominio del correo exista y tenga servidor de correo (MX).
 */
export async function GET(request: Request) {
    const email = (new URL(request.url).searchParams.get("email") ?? "").trim().toLowerCase();
    const coincide = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/.exec(email);
    if (!coincide) {
        return NextResponse.json({ valido: false, motivo: "El correo no tiene un formato válido" });
    }

    const dominio = coincide[1];
    if (NO_PERMITIDOS.has(dominio)) {
        return NextResponse.json({ valido: false, motivo: "No se aceptan correos temporales o de prueba" });
    }

    const dns = await consultarMx(dominio);
    if (!dns) {
        return NextResponse.json({
            valido: false,
            motivo: "No se pudo verificar el correo. Revisa tu conexión e inténtalo de nuevo",
            detalle: "sin respuesta del DNS",
        });
    }

    if (dns.Status === 3) {
        return NextResponse.json({
            valido: false,
            motivo: `El dominio "${dominio}" no existe`,
            detalle: "NXDOMAIN",
        });
    }

    // Registros MX reales (type 15). Un MX "." significa "este dominio no recibe correos".
    const servidoresCorreo = (dns.Answer ?? [])
        .filter((r) => r.type === 15)
        .map((r) => r.data.split(" ").pop() ?? "")
        .filter((host) => host && host !== ".");

    if (servidoresCorreo.length === 0) {
        return NextResponse.json({
            valido: false,
            motivo: `El dominio "${dominio}" no recibe correos`,
            detalle: "sin registros MX",
        });
    }

    return NextResponse.json({ valido: true, detalle: servidoresCorreo });
}