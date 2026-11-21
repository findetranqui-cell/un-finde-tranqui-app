/**
 * Schemas de Zod — las reglas de negocio del informe (precios positivos,
 * cantidades enteras, fechas no futuras, motivos obligatorios).
 * Se usan en el cliente con React Hook Form y deben reutilizarse en las
 * Server Actions (app/actions) para validar también en el servidor.
 */
import { z } from "zod";

const requerido = (mensaje: string) => ({ error: mensaje });

const entero = (campo: string, min = 0) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .int({ error: `${campo} debe ser un número entero` })
    .min(min, { error: min === 0 ? `${campo} no puede ser negativo` : `${campo} debe ser mayor a ${min - 1}` });

const precio = (campo: string) =>
  z
    .number({ error: `${campo} debe ser un número` })
    .positive({ error: `${campo} debe ser mayor a 0` })
    .multipleOf(0.01, { error: "Máximo 2 decimales" });

const fechaNoFutura = z
  .string()
  .min(1, requerido("La fecha es obligatoria"))
  .refine((v) => new Date(v).getTime() <= Date.now() + 60_000, {
    error: "La fecha no puede ser futura",
  });

// ---------- Categoría ----------
export const categoriaSchema = z.object({
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(80),
  descripcion: z
    .string()
    .trim()
    .max(500, { error: "La descripción no puede superar los 500 caracteres" })
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : v)),
  estado: z.enum(["activo", "inactivo"]).default("activo"),
});
export type CategoriaFormInput = z.input<typeof categoriaSchema>;
export type CategoriaInput = z.infer<typeof categoriaSchema>;

/**
 * Schema para editar una categoría.
 *
 * Excluye `estado` a propósito: el estado solo cambia por el flujo de
 * baja/reactivación (PATCH /api/categorias/:id), nunca por el PUT de
 * edición. Si el cliente envía `estado` en el PUT, se ignora (no se
 * valida ni se persiste).
 */
export const categoriaUpdateSchema = categoriaSchema.omit({ estado: true });
export type CategoriaUpdateInput = z.infer<typeof categoriaUpdateSchema>;

// ---------- Producto (UT-14, UT-18, UT-19, UT-27, UT-28) ----------
export const productoProveedorSchema = z.object({
  id_proveedor: z.number({ error: "Selecciona un proveedor" }).int().positive({ error: "Selecciona un proveedor" }),
  precio_compra: precio("El precio de compra"),
});

export const productoSchema = z.object({
  id_categoria: z.number({ error: "Selecciona una categoría" }).int().positive({ error: "Selecciona una categoría" }),
  nombre: z.string().trim().min(2, requerido("El nombre es obligatorio")).max(150),
  marca: z.string().trim().min(1, requerido("La marca es obligatoria")).max(80),
  capacidad: z.string().trim().min(1, requerido("La capacidad es obligatoria")).max(20),
  anada: entero("La añada", 1900).max(new Date().getFullYear(), {
    error: "La añada no puede ser futura",
  }),
  estado: z.enum(["activo", "inactivo"]),
  stock_actual: entero("El stock actual"),
  stock_minimo: entero("El stock mínimo"),
  precio_venta: precio("El precio de venta"),
  proveedores: z.array(productoProveedorSchema).superRefine((lista, ctx) => {
    // Evita el error de BD unique (id_producto, id_proveedor)
    const vistos = new Set<number>();
    lista.forEach((p, i) => {
      if (p.id_proveedor > 0 && vistos.has(p.id_proveedor)) {
        ctx.addIssue({ code: "custom", path: [i, "id_proveedor"], message: "Este proveedor ya está asociado" });
      }
      vistos.add(p.id_proveedor);
    });
  }),
});
export type ProductoInput = z.infer<typeof productoSchema>;

/**
 * Alta rápida desde una compra: el artículo nace con precio de venta cero y
 * se vincula al proveedor únicamente cuando se confirma la entrada.
 */
export const productoEntradaSchema = productoSchema.extend({
  precio_venta: z
    .number({ error: "El precio de venta debe ser un número" })
    .nonnegative({ error: "El precio de venta no puede ser negativo" })
    .multipleOf(0.01, { error: "Máximo 2 decimales" }),
});
export type ProductoEntradaInput = z.infer<typeof productoEntradaSchema>;

/** UT-71: el estado se cambia sin modificar los demás campos del producto. */
export const estadoProductoSchema = z.object({
  estado: z.enum(["activo", "inactivo"]),
  motivo: z
    .string()
    .trim()
    .max(255, { error: "El motivo no puede superar 255 caracteres" })
    .optional()
    .transform((v) => v ?? ""),
}).superRefine((v, ctx) => {
  if (v.estado === "inactivo" && v.motivo.length < 5) {
    ctx.addIssue({ code: "custom", path: ["motivo"], message: "Indica un motivo de al menos 5 caracteres" });
  }
});
export type EstadoProductoInput = z.infer<typeof estadoProductoSchema>;

/** UT-357: eliminación lógica definitiva desde la interfaz de productos. */
export const eliminarProductoSchema = z.object({
  motivo: z
    .string({ error: "Indica el motivo por el que se elimina el producto" })
    .trim()
    .min(5, { error: "Indica un motivo de al menos 5 caracteres" })
    .max(255, { error: "El motivo no puede superar 255 caracteres" }),
});
export type EliminarProductoInput = z.infer<typeof eliminarProductoSchema>;

// ---------- Movimiento de inventario (UT-30) ----------
export const movimientoSchema = z.object({
  tipo: z.enum(["entrada", "salida"]),
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: entero("La cantidad", 1),
  fecha: fechaNoFutura,
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  observaciones: z.string().max(500).optional(),
});
export type MovimientoInput = z.infer<typeof movimientoSchema>;

// ---------- Registrar merma (documento con varios productos) ----------
export const MOTIVOS_MERMA = ["Dañado", "Vencido", "Robo", "Merma Desconocida"] as const;
export const MENSAJE_MERMA_STOCK = "No se puede mermar una cantidad mayor al stock registrado en el sistema";
export const MENSAJE_MERMA_MOTIVO = "Debe seleccionar un motivo para proceder con la merma";
export const MENSAJE_MERMA_SOLO_SALIDAS = "Solo se permiten salidas: el ajuste debe ser negativo";

/** Una línea de la grilla. `cantidad` son las unidades perdidas (el ajuste en positivo). */
export const lineaMermaSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: z
    .number({ error: "La cantidad debe ser un número" })
    .int({ error: "La cantidad debe ser un número entero" })
    .min(0, { error: MENSAJE_MERMA_SOLO_SALIDAS }),
  motivo: z.string().trim(),
});

export const mermaSchema = z
  .object({
    items: z.array(lineaMermaSchema).max(200, { error: "Máximo 200 productos por merma" }),
    observaciones: z.string().trim().max(500, { error: "Máximo 500 caracteres" }).optional(),
  })
  .superRefine((v, ctx) => {
    const vistos = new Set<number>();
    v.items.forEach((item, i) => {
      if (vistos.has(item.id_producto)) {
        ctx.addIssue({ code: "custom", path: ["items", i, "id_producto"], message: "No se puede repetir el mismo producto" });
      }
      vistos.add(item.id_producto);
      if (item.cantidad > 0 && !(MOTIVOS_MERMA as readonly string[]).includes(item.motivo)) {
        ctx.addIssue({ code: "custom", path: ["items", i, "motivo"], message: MENSAJE_MERMA_MOTIVO });
      }
    });
    if (!v.items.some((item) => item.cantidad > 0)) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "Agrega al menos un producto con unidades a mermar" });
    }
  })
  // Las filas con ajuste 0 no generan líneas en el Kardex.
  .transform((v) => ({ ...v, items: v.items.filter((item) => item.cantidad > 0) }));
export type MermaInput = z.input<typeof mermaSchema>;

// ---------- Ajuste de inventario (UT-25, UT-35, UT-29) ----------
/**
 * @deprecated Reemplazado por `ajusteEspecialSchema` (UT-35, ajuste
 * multiproducto). El flujo single-product deja de usarse tras la HU
 * UT-35; se elimina en la limpieza posterior (Fase 11 del plan).
 */
export const ajusteSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  stock_fisico: entero("El stock físico"),
  motivo: z.string().min(1, requerido("Selecciona un motivo")),
  fecha: fechaNoFutura,
  observaciones: z.string().max(500).optional(),
});
/** @deprecated Usar `AjusteEspecialInput` (UT-35). */
export type AjusteInput = z.infer<typeof ajusteSchema>;

// ---------- Login (UT-8) ----------
export const loginSchema = z.object({
  email: z.email({ error: "Ingresa un correo válido" }),
  password: z.string().min(6, { error: "Mínimo 6 caracteres" }),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- Ventas ----------

const textoOpcional = (max: number) =>
  z.string().trim().max(max).nullable().optional().transform((v) => v ?? "");

const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/** Valida el dígito verificador y los prefijos admitidos para un RUC peruano. */
export function validarRucPeruano(ruc: string): string | null {
  if (!/^\d{11}$/.test(ruc)) return "El RUC debe tener 11 dígitos";
  if (!["10", "15", "20"].includes(ruc.slice(0, 2))) return "El RUC debe empezar con 10, 15 o 20";
  const suma = PESOS_RUC.reduce((total, peso, i) => total + Number(ruc[i]) * peso, 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return Number(ruc[10]) === verificador ? null : "El dígito verificador del RUC no es válido";
}

export const ventaDetalleSchema = z.object({
  id_producto: z.number({ error: "Selecciona un producto" }).int().positive({ error: "Selecciona un producto" }),
  cantidad: z.number({ error: "Cantidad requerida" }).int().positive({ error: "Cantidad mayor a 0" }),
  precio_unitario: z.number({ error: "Precio requerido" }).nonnegative({ error: "Precio no negativo" }),
  descuento_pct: z.number().min(0).max(100).default(0),
});

export const ventaSchema = z.object({
  // Algunas versiones del formulario enviaban el texto visible de la opción
  // en lugar de su valor vacío. Se acepta como alias y se normaliza a null,
  // que es la representación que usa la BD para un cliente no identificado;
  // también se acepta null cuando el formulario ya hizo esa normalización.
  tipo_doc_cliente: z
    .enum(["DNI", "RUC", "", "Cliente Vario"])
    .nullable()
    .default("")
    .transform((v) => (v === "DNI" || v === "RUC" ? v : null)),
  cliente_documento: textoOpcional(20),
  cliente_nombre: textoOpcional(200),
  forma_pago: z.enum(["efectivo", "tarjeta", "yape_plin", "transferencia"]),
  observacion: z.string().trim().max(255).optional().transform((v) => v ?? ""),
  items: z.array(ventaDetalleSchema).min(1, { error: "Agrega al menos un producto" }),
}).superRefine((v, ctx) => {
  const tipo = v.tipo_doc_cliente;
  if (tipo === "DNI" && v.cliente_documento && !/^\d{8}$/.test(v.cliente_documento)) {
    ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: "El DNI debe tener 8 dígitos" });
  }
  if (tipo === "RUC" && v.cliente_documento) {
    const errorRuc = validarRucPeruano(v.cliente_documento);
    if (errorRuc) ctx.addIssue({ code: "custom", path: ["cliente_documento"], message: errorRuc });
  }
  if (v.cliente_documento && !tipo) {
    ctx.addIssue({ code: "custom", path: ["tipo_doc_cliente"], message: "Selecciona DNI o RUC" });
  }
  if (v.cliente_documento && !v.cliente_nombre) {
    ctx.addIssue({ code: "custom", path: ["cliente_nombre"], message: "Obligatorio cuando consignas un documento" });
  }
});
export type VentaInput = z.infer<typeof ventaSchema>;
export type VentaFormInput = z.input<typeof ventaSchema>;

export interface ProductoParaStock {
  id_producto: number;
  nombre?: string;
  stock_actual: number;
}

export function crearVentaSchema(productos: ProductoParaStock[], validarStock = true) {
  return ventaSchema.superRefine((v, ctx) => {
    if (!validarStock) return;
    v.items.forEach((item, index) => {
      const producto = productos.find((p) => p.id_producto === Number(item.id_producto));
      if (producto && item.cantidad > producto.stock_actual) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "cantidad"],
          message: `Solo hay ${producto.stock_actual} ${producto.stock_actual === 1 ? "unidad" : "unidades"}${producto.nombre ? ` de "${producto.nombre}"` : ""} en stock`,
        });
      }
    });
  });
}

export const anularVentaSchema = z.object({
  motivo: z.string().trim().min(5, { error: "El motivo debe tener al menos 5 caracteres" }).max(255),
});
export type AnularVentaInput = z.infer<typeof anularVentaSchema>;

// Catálogos de motivos (se pueden mover a una tabla después)
export const MOTIVOS_MOVIMIENTO = {
  entrada: ["Compra a proveedor", "Devolución de cliente", "Transferencia entre sedes", "Otro"],
  salida: ["Venta", "Consumo interno", "Devolución a proveedor", "Transferencia entre sedes", "Otro"],
} as const;

/**
 * @deprecated El flujo single-product de UT-25/UT-29 se reemplaza por
 * `MOTIVOS_AJUSTE_ESPECIAL` (UT-35). Se conserva para el filtro del
 * historial de ajustes antiguos hasta la limpieza posterior.
 */
export const MOTIVOS_AJUSTE = [
  "Diferencia por conteo físico",
  "Error de registro previo",
  "Producto no registrado",
  "Otra causa",
] as const;

/**
 * Motivos del ajuste especial según el signo de la diferencia (UT-35).
 * Catálogos cerrados y sin "Otros". Deben mantenerse sincronizados con los
 * arrays `v_motivos_sobrante` / `v_motivos_faltante` de la RPC
 * `registrar_ajuste_especial`.
 */
export const MOTIVOS_AJUSTE_SOBRANTE = [
  "Sobrante de Inventario",
  "Devolución de cliente no registrada",
  "Reclasificación de Código",
  "Error de registro previo",
] as const;

export const MOTIVOS_AJUSTE_FALTANTE = [
  "Faltante de Inventario",
  "Consumo Interno / Muestras",
  "Merma no registrada",
  "Reclasificación de Código",
  "Error de registro previo",
] as const;

export type MotivoAjusteEspecial =
  | (typeof MOTIVOS_AJUSTE_SOBRANTE)[number]
  | (typeof MOTIVOS_AJUSTE_FALTANTE)[number];

/**
 * Unión deduplicada de ambos catálogos. La usa el schema base del endpoint
 * (que no conoce el stock teórico) y el filtro del historial, para cubrir
 * también los motivos de ajustes antiguos.
 */
export const MOTIVOS_AJUSTE_ESPECIAL = [
  "Sobrante de Inventario",
  "Devolución de cliente no registrada",
  "Reclasificación de Código",
  "Error de registro previo",
  "Faltante de Inventario",
  "Consumo Interno / Muestras",
  "Merma no registrada",
] as const satisfies readonly MotivoAjusteEspecial[];

/**
 * Catálogo aplicable según el signo de (stock_fisico − stock_teorico).
 * Devuelve `null` cuando no hay diferencia o aún no hay conteo: en esos
 * casos no se exige motivo (la fila se omite del Kardex o está incompleta).
 */
export function motivosAjustePorSigno(
  diferencia: number | null,
): readonly MotivoAjusteEspecial[] | null {
  if (diferencia === null || diferencia === 0) return null;
  return diferencia > 0 ? MOTIVOS_AJUSTE_SOBRANTE : MOTIVOS_AJUSTE_FALTANTE;
}

/** True si el motivo pertenece al catálogo del signo de la diferencia. */
export function esMotivoAjusteValido(
  motivo: string,
  diferencia: number | null,
): boolean {
  const catalogo = motivosAjustePorSigno(diferencia);
  if (!catalogo) return true;
  return (catalogo as readonly string[]).includes(motivo);
}

// ---------------------------------------------------------------------------
// Motivos de baja / anulación (Fase 1)
//
// Cada lista termina en "Otros". Cuando el usuario elige "Otros", se abre
// una caja de texto libre y el valor que se persiste es ese texto (Opción A
// del plan: sin prefijo ni concatenación). Para el resto de opciones se
// persiste el texto de la opción tal cual.
//
// La resolución final se hace en el helper `motivoFinal()` de `lib/utils.ts`,
// que el modal compartido usa antes de hacer el fetch al endpoint.
// ---------------------------------------------------------------------------
export const MOTIVOS_BAJA_CATEGORIA = [
  "Categoría duplicada",
  "Categoría obsoleta",
  "Error de creación",
  "Otros",
] as const;

export const MOTIVOS_BAJA_PRODUCTO = [
  "Producto descontinuado",
  "Dañado",
  "Fuera de catálogo",
  "Error de registro",
  "Otros",
] as const;

export const MOTIVOS_BAJA_PROVEEDOR = [
  "Proveedor suspendido",
  "Fuera de operación",
  "Conflicto comercial",
  "Error de registro",
  "Otros",
] as const;

export const MOTIVOS_ANULACION_VENTA = [
  "Devolución del cliente",
  "Venta duplicada",
  "Error de digitación",
  "Producto no disponible",
  "Otros",
] as const;

export const MOTIVOS_ANULACION_ENTRADA = [
  "Compra duplicada",
  "Error de digitación",
  "Devolución al proveedor",
  "Documento incorrecto",
  "Otros",
] as const;

// El schema y tipo de categoría se definen junto a los schemas de productos,
// para que formularios, altas y ediciones compartan exactamente las mismas reglas.
// El motivo es obligatorio solo al dar de baja (estado = "inactivo"), igual
// que en productos y proveedores.
export const estadoCategoriaSchema = z
  .object({
    estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
    motivo: z
      .string()
      .trim()
      .max(255, { error: "El motivo no puede superar 255 caracteres" })
      .optional()
      .transform((v) => v ?? ""),
  })
  .superRefine((v, ctx) => {
    if (v.estado === "inactivo" && v.motivo.length < 5) {
      ctx.addIssue({ code: "custom", path: ["motivo"], message: "Indica un motivo de al menos 5 caracteres" });
    }
  });
export type EstadoCategoriaInput = z.infer<typeof estadoCategoriaSchema>;

// ---------- Proveedor (UT-20, UT-23, UT-26, UT-27, UT-28) ----------
export const proveedorSchema = z.object({
  nombre: z
    .string()
    .trim()
    .min(2, requerido("El nombre es obligatorio"))
    .max(100, requerido("El nombre no puede pasar de 100 caracteres")),
  ruc: z
    .string()
    .trim()
    .min(11, { error: "El RUC es obligatorio y debe tener 11 dígitos" })
    .max(11, requerido("El RUC no puede pasar de 11 dígitos"))
    .refine((v) => /^\d{11}$/.test(v), { error: "El RUC debe tener 11 dígitos" }),
  direccion: z.string().trim().max(255, requerido("La dirección no puede pasar de 255 caracteres")),
  contacto: z
    .string()
    .trim()
    .min(2, { error: "La persona de contacto es obligatoria" })
    .max(120, requerido("El contacto no puede pasar de 120 caracteres")),
  telefono: z
    .string()
    .trim()
    .min(6, { error: "El teléfono es obligatorio" })
    .max(20, requerido("El teléfono no puede pasar de 20 caracteres"))
    .refine((v) => /^[0-9+()\s-]{6,20}$/.test(v), { error: "Ingresa un teléfono válido" }),
  email: z
    .string()
    .trim()
    .min(1, { error: "El correo electrónico es obligatorio" })
    .max(150, requerido("El correo no puede pasar de 150 caracteres"))
    .refine((v) => z.email().safeParse(v).success, { error: "Ingresa un correo válido" }),
  estado: z.enum(["activo", "inactivo"]),
});
export type ProveedorInput = z.infer<typeof proveedorSchema>;

export const estadoProveedorSchema = z.object({
  estado: z.enum(["activo", "inactivo"], { error: "Estado inválido" }),
  motivo: z
    .string()
    .trim()
    .max(255, { error: "El motivo no puede superar 255 caracteres" })
    .optional()
    .transform((v) => v ?? ""),
}).superRefine((v, ctx) => {
  if (v.estado === "inactivo" && v.motivo.length < 5) {
    ctx.addIssue({ code: "custom", path: ["motivo"], message: "Indica un motivo de al menos 5 caracteres" });
  }
});
export type EstadoProveedorInput = z.infer<typeof estadoProveedorSchema>;


// ---------------------------------------------------------------------------
// Ajuste especial multiproducto (UT-35)
//
// Modelo de datos:
//   - Una fila por producto afectado.
//   - El stock teórico NO viaja en el payload: el cliente lo usa para
//     calcular el impacto y el backend lo vuelve a leer con FOR UPDATE
//     dentro de la RPC `registrar_ajuste_especial`.
//   - `stock_fisico` es el conteo real que digita el supervisor.
//   - `motivo` es obligatorio en cada fila (CA 4).
//
// Reglas validadas aquí:
//   * CA 3: `stock_fisico >= 0`. Como el stock teórico siempre es >= 0
//     (constraint en la BD), un `stock_fisico` negativo es la única forma
//     de que "la salida supere el stock registrado". El mensaje es el
//     texto exacto del criterio de aceptación.
//   * CA 4: `motivo` debe pertenecer al catálogo formal. El enum y su
//     mensaje cubren los casos `""`, `null`, `undefined` y valores fuera
//     del catálogo.
//   * CA 6: las filas con diferencia 0 son válidas (el backend las omite);
//     el cliente las excluye del resumen de impacto, no del payload.
//   * Sin duplicados de producto en el batch.
// ---------------------------------------------------------------------------

/**
 * Schema de una fila del ajuste especial.
 *
 * El mensaje de `stock_fisico < 0` es literalmente el del CA 3 para que
 * el cliente lo muestre tal cual (validación en línea + al confirmar).
 */
export const ajusteEspecialItemSchema = z.object({
  id_producto: z
    .number({ error: "Selecciona un producto" })
    .int({ error: "Selecciona un producto" })
    .positive({ error: "Selecciona un producto" }),
  stock_fisico: z
    .number({ error: "El stock físico debe ser un número" })
    .int({ error: "El stock físico debe ser un número entero" })
    .min(0, {
      error:
        "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema",
    }),
  motivo: z.enum(MOTIVOS_AJUSTE_ESPECIAL, {
    error:
      "Debe seleccionar un motivo de ajuste válido para cada producto afectado",
  }),
});
export type AjusteEspecialItemInput = z.infer<typeof ajusteEspecialItemSchema>;

/**
 * Payload completo de un ajuste especial (varias filas + observación).
 *
 * El `superRefine` solo cubre lo que el schema de fila no puede: evitar
 * que el mismo producto aparezca dos veces (el backend también lo
 * revalida, pero aquí el error se pinta en la fila exacta).
 */
export const ajusteEspecialSchema = z
  .object({
    items: z
      .array(ajusteEspecialItemSchema)
      .min(1, { error: "Agrega al menos un producto al ajuste" })
      .max(200, { error: "No puedes agregar más de 200 productos en un ajuste" }),
    observacion: z
      .string()
      .trim()
      .max(500, { error: "La observación no puede superar 500 caracteres" })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const vistos = new Set<number>();
    v.items.forEach((item, index) => {
      if (vistos.has(item.id_producto)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "id_producto"],
          message: "No se puede repetir el mismo producto en el ajuste",
        });
      }
      vistos.add(item.id_producto);
    });
  });
export type AjusteEspecialInput = z.infer<typeof ajusteEspecialSchema>;


// ---------- Sugerencias de compra (UT-247) ----------
//
// Valida los query params del endpoint GET
// /api/compras-sugeridas/sugerencias. `desde` y `hasta` son fechas ISO
// (YYYY-MM-DD). La comparación lexicográfica de strings ISO equivale a la
// comparación cronológica, por lo que no hace falta convertirlas a Date.
// La comprobación de "no futura" usa la fecha en horario del servidor
// (en-CA produce YYYY-MM-DD) para no desviarse por UTC en zonas como Lima.
const hoyLocalISO = () => new Date().toLocaleDateString("en-CA");

export const periodoQuerySchema = z
  .object({
    desde: z
      .string({ error: "La fecha desde es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha desde debe tener formato YYYY-MM-DD" }),
    hasta: z
      .string({ error: "La fecha hasta es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha hasta debe tener formato YYYY-MM-DD" }),
    id_proveedor: z.coerce
      .number({ error: "id_proveedor debe ser numérico" })
      .int({ error: "id_proveedor debe ser entero" })
      .positive({ error: "id_proveedor debe ser mayor a 0" })
      .optional(),
  })
  .refine((v) => v.desde <= v.hasta, {
    error: "La fecha desde no puede ser mayor que la fecha hasta",
    path: ["desde"],
  })
  .refine((v) => v.hasta <= hoyLocalISO(), {
    error: "La fecha hasta no puede ser futura",
    path: ["hasta"],
  });

export type PeriodoQuery = z.infer<typeof periodoQuerySchema>;

// ---------- Dashboard · productos más vendidos (UT-247) ----------
//
// El endpoint GET /api/dashboard/productos-mas-vendidos recibe desde, hasta y
// un límite opcional (1..50) para el top N. Reutiliza las mismas reglas de
// fechas que el generador para que el rango del card y el del generador sean
// siempre consistentes.
export const dashboardQuerySchema = z
  .object({
    desde: z
      .string({ error: "La fecha desde es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha desde debe tener formato YYYY-MM-DD" }),
    hasta: z
      .string({ error: "La fecha hasta es obligatoria" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "La fecha hasta debe tener formato YYYY-MM-DD" }),
    limite: z.coerce
      .number({ error: "limite debe ser numérico" })
      .int({ error: "limite debe ser entero" })
      .min(1, { error: "limite debe ser mayor o igual a 1" })
      .max(50, { error: "limite no puede superar 50" })
      .default(10),
  })
  .refine((v) => v.desde <= v.hasta, {
    error: "La fecha desde no puede ser mayor que la fecha hasta",
    path: ["desde"],
  })
  .refine((v) => v.hasta <= hoyLocalISO(), {
    error: "La fecha hasta no puede ser futura",
    path: ["hasta"],
  });

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
