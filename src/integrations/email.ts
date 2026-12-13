import "server-only";

/**
 * Verificación de que un correo existe de verdad.
 * La usan /api/validar-email (formulario de proveedores) y el alta de usuarios.
 *
 * 1) El dominio debe existir y tener servidor de correo (MX). Gratis, por DNS sobre HTTPS.
 * 2) Si hay ABSTRACT_EMAIL_KEY, se pregunta a Abstract (Email Reputation) si la casilla existe.
 *    Solo se rechaza cuando Abstract dice claramente que NO existe.
 */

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

type ResultadoCasilla = {
    estado: "existe" | "no_existe" | "desconocido";
    temporal?: boolean;
    sugerencia?: string;
    detalle?: string;
};

export type VerificacionCorreo =
    | { valido: true; casilla: "existe" | "desconocido"; detalle?: unknown }
    | { valido: false; motivo: string; detalle?: unknown };

/** Lee un booleano de Abstract: viene como { value: true } o directamente true. */
function leerBool(v: unknown): boolean | undefined {
    if (typeof v === "boolean") return v;
    if (v && typeof v === "object" && "value" in v) {
        const valor = (v as { value: unknown }).value;
        return typeof valor === "boolean" ? valor : undefined;
    }
    return undefined;
}

/**
 * Pregunta a Abstract (Email Reputation) si la casilla existe (verificación SMTP).
 * Si no hay clave, se acabó la cuota o el servicio falla, devuelve "desconocido"
 * y nos quedamos con la revisión de dominio (MX).
 */
async function verificarCasilla(email: string): Promise<ResultadoCasilla> {
    const clave = process.env.ABSTRACT_EMAIL_KEY;
    if (!clave) return { estado: "desconocido", detalle: "sin ABSTRACT_EMAIL_KEY" };

    try {
        const url = `https://emailreputation.abstractapi.com/v1/?api_key=${clave}&email=${encodeURIComponent(email)}`;
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (!res.ok) {
            // 401: clave incorrecta · 422: se acabó la cuota · 429: demasiadas consultas por segundo
            return { estado: "desconocido", detalle: `Abstract respondió ${res.status}` };
        }
        const d = await res.json();

        // Formato v1 ("deliverability") o formato nuevo ("email_deliverability.status")
        const estado = String(d.deliverability ?? d.email_deliverability?.status ?? "").toUpperCase();
        const smtp = leerBool(d.is_smtp_valid) ?? leerBool(d.email_deliverability?.is_smtp_valid);
        if (estado === "" && smtp === false) {
            return { estado: "no_existe", detalle: "SMTP inválido" };
        }
        const temporal = leerBool(d.is_disposable_email) ?? leerBool(d.email_quality?.is_disposable);
        const sugerencia = (d.autocorrect ?? d.suggested_correction ?? "") || undefined;

        // Solo "UNDELIVERABLE" es un no rotundo; con "UNKNOWN" (p. ej. Gmail bloquea la consulta) dejamos pasar
        if (estado === "UNDELIVERABLE") {
            return { estado: "no_existe", temporal, sugerencia, detalle: estado || "SMTP inválido" };
        }
        return { estado: estado === "DELIVERABLE" ? "existe" : "desconocido", temporal, sugerencia, detalle: estado };
    } catch {
        return { estado: "desconocido", detalle: "Abstract no respondió" };
    }
}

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

/** Revisa que el correo exista. Ver la descripción al inicio del archivo. */
export async function verificarCorreo(emailEntrada: string): Promise<VerificacionCorreo> {
    const email = emailEntrada.trim().toLowerCase();
    const coincide = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/.exec(email);
    if (!coincide) {
        return { valido: false, motivo: "El correo no tiene un formato válido" };
    }

    const dominio = coincide[1];
    if (NO_PERMITIDOS.has(dominio)) {
        return { valido: false, motivo: "No se aceptan correos temporales o de prueba" };
    }

    const dns = await consultarMx(dominio);
    if (!dns) {
        return {
            valido: false,
            motivo: "No se pudo verificar el correo. Revisa tu conexión e inténtalo de nuevo",
            detalle: "sin respuesta del DNS",
        };
    }

    if (dns.Status === 3) {
        return { valido: false, motivo: `El dominio "${dominio}" no existe`, detalle: "NXDOMAIN" };
    }

    // Registros MX reales (type 15). Un MX "." significa "este dominio no recibe correos".
    const servidoresCorreo = (dns.Answer ?? [])
        .filter((r) => r.type === 15)
        .map((r) => r.data.split(" ").pop() ?? "")
        .filter((host) => host && host !== ".");

    if (servidoresCorreo.length === 0) {
        return { valido: false, motivo: `El dominio "${dominio}" no recibe correos`, detalle: "sin registros MX" };
    }

    const casilla = await verificarCasilla(email);
    if (casilla.temporal) {
        return { valido: false, motivo: "No se aceptan correos temporales o de prueba" };
    }
    if (casilla.estado === "no_existe") {
        const sugerencia = casilla.sugerencia && casilla.sugerencia !== email ? `. ¿Quisiste decir ${casilla.sugerencia}?` : "";
        return { valido: false, motivo: `El correo "${email}" no existe${sugerencia}`, detalle: casilla.detalle };
    }

    return { valido: true, casilla: casilla.estado, detalle: casilla.detalle ?? servidoresCorreo };
}
