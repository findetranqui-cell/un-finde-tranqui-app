"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Check,
  CircleAlert,
  CircleCheck,
  FileText,
  Info,
  PackageX,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { MENSAJE_MERMA_MOTIVO, MENSAJE_MERMA_SOLO_SALIDAS, MENSAJE_MERMA_STOCK, MOTIVOS_MERMA } from "@/modules/mermas/mermas.schema";
import { registrarMerma, type MermaRegistrada } from "@/modules/inventario/inventario.actions";
import type { ProductoMerma } from "@/modules/mermas/mermas.service";
import { textoCostoPromedio } from "@/modules/inventario/costos";
import { cn, codigoProducto, formatSoles } from "@/shared/utils";
import { Input, Select, Textarea } from "@/shared/ui/field";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Alert } from "@/shared/ui/alert";
import { Modal } from "@/shared/ui/modal";

/** Una fila de la grilla. Se guardan los textos para permitir escribir "-" o borrar. */
type FilaGrilla = {
  id_producto: number;
  fisico: string; // stock físico contado
  ajuste: string; // físico − teórico (siempre ≤ 0)
  motivo: string;
};

type FilaCalculada = FilaGrilla & {
  producto: ProductoMerma;
  ajusteNum: number | null; // null si el texto no es un entero válido
  unidades: number; // unidades mermadas (positivo)
  perdida: number;
  errorCantidad: string | null;
  errorMotivo: string | null;
};

const MAX_SUGERENCIAS = 8;
const ENTERO = /^-?\d+$/;

/** Minúsculas y sin tildes, para buscar "anejo" y encontrar "Añejo". */
function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function calcular(fila: FilaGrilla, producto: ProductoMerma): FilaCalculada {
  const ajusteNum = ENTERO.test(fila.ajuste.trim()) ? Number(fila.ajuste) : null;
  const unidades = ajusteNum !== null && ajusteNum < 0 ? -ajusteNum : 0;

  let errorCantidad: string | null = null;
  if (ajusteNum === null) errorCantidad = "Ingresa un número entero";
  else if (ajusteNum > 0) errorCantidad = MENSAJE_MERMA_SOLO_SALIDAS;
  else if (unidades > producto.stock_actual) errorCantidad = MENSAJE_MERMA_STOCK;
  else if (unidades > 0 && producto.costo_unitario <= 0)
    errorCantidad = "El producto no tiene costo unitario registrado";

  const errorMotivo = unidades > 0 && !fila.motivo ? MENSAJE_MERMA_MOTIVO : null;

  return {
    ...fila,
    producto,
    ajusteNum,
    unidades,
    perdida: Math.round(unidades * producto.costo_unitario * 100) / 100,
    errorCantidad,
    errorMotivo,
  };
}

/** Pérdida en negativo, como se muestra en la grilla: −S/ 12.00 */
const perdidaTexto = (monto: number) => (monto > 0 ? formatSoles(-monto) : formatSoles(0));

/**
 * Registrar Merma: grilla de productos, valorización de la pérdida y
 * confirmación en dos pasos.
 *
 * El buscador muestra la lista de productos al recibir el foco, sin exigir
 * texto (mismo comportamiento que el autocomplete de Ajustes): con el campo
 * vacío ofrece los primeros productos disponibles y escribir solo filtra.
 * Los productos sin stock siguen visibles pero deshabilitados, al final de
 * la lista, para que la primera pantalla ya sea accionable.
 */
export function MermaForm({
  productos,
  usuario,
  fechaRegistro,
  numeroDocumento,
}: {
  productos: ProductoMerma[];
  usuario: string;
  /** Fecha del servidor ya formateada (dd/mm/aaaa). */
  fechaRegistro: string;
  /** Código referencial del próximo documento (MER-000123) o null si no se conoce. */
  numeroDocumento: string | null;
}) {
  const router = useRouter();
  const [filas, setFilas] = useState<FilaGrilla[]>([]);
  const [observaciones, setObservaciones] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [listaAbierta, setListaAbierta] = useState(false);
  const [resaltada, setResaltada] = useState(0);
  const [intentoConfirmar, setIntentoConfirmar] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [enfocar, setEnfocar] = useState<number | null>(null);
  const [ultima, setUltima] = useState<MermaRegistrada | null>(null);

  const ajusteRefs = useRef(new Map<number, HTMLInputElement>());
  const buscadorRef = useRef<HTMLDivElement>(null);
  const inputBusquedaRef = useRef<HTMLInputElement>(null);

  const porId = useMemo(
    () => new Map(productos.map((p) => [p.id_producto, p])),
    [productos],
  );

  // Si el producto ya no está disponible (p. ej. tras aplicar otra merma), se descarta la fila.
  const calculadas = useMemo(
    () =>
      filas.flatMap((f) => {
        const p = porId.get(f.id_producto);
        return p ? [calcular(f, p)] : [];
      }),
    [filas, porId],
  );

  // Las filas con cantidad inválida no suman a la pérdida hasta que se corrijan.
  const afectadas = calculadas.filter((f) => f.unidades > 0 && !f.errorCantidad);
  const sinVariacion = calculadas.filter((f) => f.ajusteNum === 0).length;
  const totalUnidades = afectadas.reduce((s, f) => s + f.unidades, 0);
  const totalPerdida =
    Math.round(afectadas.reduce((s, f) => s + f.perdida, 0) * 100) / 100;
  const hayErrorStock = calculadas.some((f) => f.errorCantidad === MENSAJE_MERMA_STOCK);

  // ---- Buscador ----
  /**
   * Candidatos ya ordenados: primero los que tienen stock (los únicos que se
   * pueden mermar) y después los agotados, que se muestran deshabilitados.
   * Con el buscador vacío no se filtra nada: la lista se ofrece igual.
   */
  const coincidencias = useMemo(() => {
    const q = normalizar(busqueda.trim());
    const agregados = new Set(filas.map((f) => f.id_producto));
    const candidatos = productos
      .filter((p) => !agregados.has(p.id_producto))
      .filter(
        (p) =>
          !q ||
          normalizar(
            `${codigoProducto(p.id_producto)} ${p.nombre} ${p.marca} ${p.capacidad}`,
          ).includes(q),
      );
    return [
      ...candidatos.filter((p) => p.stock_actual > 0),
      ...candidatos.filter((p) => p.stock_actual <= 0),
    ];
  }, [busqueda, productos, filas]);

  const sugerencias = useMemo(
    () => coincidencias.slice(0, MAX_SUGERENCIAS),
    [coincidencias],
  );

  // Al encogerse la lista (se agregó un producto o se escribió algo), el
  // resaltado no puede quedar apuntando fuera de rango.
  useEffect(() => {
    setResaltada((i) => Math.min(i, Math.max(sugerencias.length - 1, 0)));
  }, [sugerencias.length]);

  useEffect(() => {
    const cerrar = (e: MouseEvent) => {
      if (!buscadorRef.current?.contains(e.target as Node)) setListaAbierta(false);
    };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, []);

  // Al agregar un producto, el cursor pasa a su columna "Ajuste".
  useEffect(() => {
    if (enfocar === null) return;
    ajusteRefs.current.get(enfocar)?.select();
    setEnfocar(null);
  }, [enfocar, filas]);

  function agregar(p: ProductoMerma | undefined) {
    if (!p || p.stock_actual <= 0) return;
    setUltima(null);
    setFilas((prev) => [
      ...prev,
      { id_producto: p.id_producto, fisico: String(p.stock_actual), ajuste: "0", motivo: "" },
    ]);
    setBusqueda("");
    setListaAbierta(false);
    setResaltada(0);
    setEnfocar(p.id_producto);
  }

  /** Botón "Agregar producto": agrega la sugerencia resaltada o abre la lista. */
  function agregarDesdeBoton() {
    const p = sugerencias[resaltada];
    if (p && p.stock_actual > 0) return agregar(p);

    inputBusquedaRef.current?.focus();
    setListaAbierta(true);

    if (sugerencias.length === 0) {
      toast.info(
        busqueda.trim()
          ? "No hay productos que coincidan con la búsqueda"
          : "No hay productos disponibles para agregar",
      );
    } else if (p && p.stock_actual <= 0) {
      toast.info("Ese producto no tiene stock disponible para mermar");
    }
  }

  function onTeclaBuscador(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!listaAbierta) {
        setListaAbierta(true);
        return;
      }
      setResaltada((i) => Math.min(i + 1, sugerencias.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!listaAbierta) {
        setListaAbierta(true);
        return;
      }
      setResaltada((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Tras cerrar con Esc, Enter vuelve a abrir en vez de agregar a ciegas.
      if (!listaAbierta) {
        setListaAbierta(true);
        return;
      }
      agregar(sugerencias[resaltada]);
    } else if (e.key === "Escape") {
      setListaAbierta(false);
    }
  }

  // ---- Edición de filas ----
  function actualizar(id: number, cambios: Partial<FilaGrilla>) {
    setFilas((prev) => prev.map((f) => (f.id_producto === id ? { ...f, ...cambios } : f)));
  }

  function cambiarFisico(fila: FilaCalculada, valor: string) {
    const limpio = valor.replace(/[^\d]/g, "");
    actualizar(fila.id_producto, {
      fisico: limpio,
      ajuste: limpio === "" ? "" : String(Number(limpio) - fila.producto.stock_actual),
    });
  }

  function cambiarAjuste(fila: FilaCalculada, valor: string) {
    // Solo salidas: se descarta el "+" y un número sin signo se toma como negativo.
    let limpio = valor.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "");
    if (/^\d+$/.test(limpio) && Number(limpio) > 0) limpio = `-${limpio}`;
    const cambios: Partial<FilaGrilla> = { ajuste: limpio };
    if (ENTERO.test(limpio))
      cambios.fisico = String(fila.producto.stock_actual + Number(limpio));
    actualizar(fila.id_producto, cambios);
  }

  function quitar(id: number) {
    setFilas((prev) => prev.filter((f) => f.id_producto !== id));
  }

  function limpiar() {
    setFilas([]);
    setObservaciones("");
    setBusqueda("");
    setIntentoConfirmar(false);
  }

  // ---- Confirmación ----
  function abrirConfirmacion() {
    setIntentoConfirmar(true);
    const conError = calculadas.find((f) => f.errorCantidad || f.errorMotivo);
    if (conError) {
      toast.error(conError.errorCantidad ?? conError.errorMotivo);
      return;
    }
    if (afectadas.length === 0) {
      toast.error("Agrega al menos un producto con unidades a mermar");
      return;
    }
    setConfirmando(true);
  }

  const cerrarConfirmacion = useCallback(() => {
    if (!enviando) setConfirmando(false);
  }, [enviando]);

  async function aplicar() {
    setEnviando(true);
    try {
      const res = await registrarMerma({
        items: calculadas.map((f) => ({
          id_producto: f.id_producto,
          cantidad: f.unidades,
          motivo: f.motivo,
        })),
        observaciones,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.mensaje, {
        description: `Pérdida registrada: ${formatSoles(totalPerdida)}`,
      });
      setConfirmando(false);
      limpiar();
      setUltima(res.data);
      router.refresh(); // stock teórico y N° de documento actualizados
    } finally {
      setEnviando(false);
    }
  }

  const productoResaltado = listaAbierta ? sugerencias[resaltada] : undefined;

  return (
    <>
      {/* Datos del documento */}
      <div className="mb-5 flex flex-wrap items-center gap-x-10 gap-y-3 rounded-xl border border-sky-200 bg-sky-50 px-5 py-4">
        <div className="flex items-center gap-3">
          <CalendarDays className="size-5 text-navy" />
          <div>
            <p className="text-xs text-slate-600">Fecha de registro</p>
            <p className="font-mono text-sm font-semibold text-navy">{fechaRegistro}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <FileText className="size-5 text-navy" />
          <div>
            <p className="text-xs text-slate-600">N° Documento</p>
            <p className="font-mono text-sm font-semibold text-navy">
              {numeroDocumento ?? "Se asigna al confirmar"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:ml-auto sm:border-l sm:border-sky-200 sm:pl-10">
          <Info className="size-5 shrink-0 text-navy" />
          <p className="text-sm text-slate-700">Solo se permiten salidas (cantidades negativas).</p>
        </div>
      </div>

      {ultima && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm text-emerald-900"
        >
          <CircleCheck className="size-5 shrink-0 text-success" />
          <p>
            Merma <strong className="font-mono">{ultima.codigo}</strong> aplicada al Kardex:{" "}
            <strong className="font-mono">−{ultima.total_unidades}</strong> und. · pérdida{" "}
            <strong className="font-mono">{formatSoles(ultima.total_perdida)}</strong>
          </p>
          <Link
            href="/mermas"
            className="font-medium text-emerald-800 underline hover:text-emerald-950 sm:ml-auto"
          >
            Ver en el historial
          </Link>
          <button
            type="button"
            onClick={() => setUltima(null)}
            className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100"
            aria-label="Cerrar aviso"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* 1. Productos a mermar */}
      <Card className="mb-5">
        <div className="flex items-center gap-2 px-4 pt-4">
          <span className="grid size-6 place-items-center rounded-full bg-navy text-xs font-semibold text-white">
            1
          </span>
          <h2 className="text-base font-semibold text-navy">Productos a mermar</h2>
        </div>

        <div className="flex flex-wrap gap-3 p-4">
          <div ref={buscadorRef} className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              ref={inputBusquedaRef}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={listaAbierta}
              aria-controls="sugerencias-merma"
              aria-activedescendant={
                productoResaltado ? `sugerencia-merma-${productoResaltado.id_producto}` : undefined
              }
              aria-label="Buscar producto por nombre"
              placeholder="Elige un producto o escribe para buscar…"
              className="pl-9"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setListaAbierta(true);
                setResaltada(0);
              }}
              onFocus={() => setListaAbierta(true)}
              onKeyDown={onTeclaBuscador}
            />
            {listaAbierta && (
              <ul
                id="sugerencias-merma"
                role="listbox"
                aria-label="Productos disponibles"
                className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-md border border-border bg-white py-1 shadow-lg"
              >
                {sugerencias.length === 0 && (
                  <li role="presentation" className="px-3 py-2 text-sm text-muted">
                    {busqueda.trim()
                      ? "No hay productos que coincidan."
                      : "No hay productos disponibles para agregar."}
                  </li>
                )}
                {sugerencias.map((p, i) => {
                  const sinStock = p.stock_actual <= 0;
                  return (
                    <li
                      key={p.id_producto}
                      id={`sugerencia-merma-${p.id_producto}`}
                      role="option"
                      aria-selected={i === resaltada}
                      aria-disabled={sinStock}
                      onMouseEnter={() => setResaltada(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        agregar(p);
                      }}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm",
                        i === resaltada && !sinStock && "bg-brand-tint",
                        sinStock && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <span>
                        <span className="mr-2 font-mono text-xs text-muted">
                          {codigoProducto(p.id_producto)}
                        </span>
                        <span className="font-medium text-slate-900">{p.nombre}</span>
                        <span className="text-muted">
                          {" · "}
                          {[p.marca, p.capacidad].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-xs text-muted">
                        {sinStock ? "Sin stock" : `Stock: ${p.stock_actual}`}
                      </span>
                    </li>
                  );
                })}
                {coincidencias.length > MAX_SUGERENCIAS && (
                  <li
                    role="presentation"
                    className="mt-1 border-t border-border px-3 py-2 text-[11px] text-muted"
                  >
                    {busqueda.trim()
                      ? `${coincidencias.length - MAX_SUGERENCIAS} coincidencia(s) más. Escribe para acotar la búsqueda.`
                      : `Mostrando ${MAX_SUGERENCIAS} de ${coincidencias.length} productos. Escribe para filtrar.`}
                  </li>
                )}
              </ul>
            )}
          </div>
          <Button onClick={agregarDesdeBoton}>
            <Plus className="size-4" /> Agregar producto
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-navy text-left text-xs tracking-wide text-white uppercase">
              <tr>
                <th className="px-3 py-3 font-medium">#</th>
                <th className="px-3 py-3 font-medium">Código</th>
                <th className="px-3 py-3 font-medium">Producto</th>
                <th className="px-3 py-3 text-center font-medium">Stock teórico</th>
                <th className="px-3 py-3 text-center font-medium">Stock físico</th>
                <th className="px-3 py-3 text-center font-medium">Ajuste</th>
                <th className="px-3 py-3 font-medium">Motivo</th>
                <th className="px-3 py-3 text-right font-medium">Costo unitario</th>
                <th className="px-3 py-3 text-right font-medium">Total</th>
                <th className="px-3 py-3">
                  <span className="sr-only">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {calculadas.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-muted">
                    <PackageX className="mx-auto mb-2 size-6 text-slate-300" />
                    Elige un producto de la lista del buscador para agregarlo a la merma.
                  </td>
                </tr>
              )}
              {calculadas.map((f, i) => {
                const mostrarMotivo = intentoConfirmar && !!f.errorMotivo;
                return (
                  <tr key={f.id_producto} className="align-top">
                    <td className="px-3 py-3 font-semibold text-slate-700">{i + 1}</td>
                    <td className="px-3 py-3 font-mono text-xs whitespace-nowrap text-muted">
                      {codigoProducto(f.id_producto)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{f.producto.nombre}</div>
                      <div className="text-xs text-muted">
                        {[f.producto.marca, f.producto.capacidad].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center font-mono">{f.producto.stock_actual}</td>
                    <td className="px-3 py-3">
                      <Input
                        inputMode="numeric"
                        aria-label={`Stock físico de ${f.producto.nombre}`}
                        className="mx-auto w-20 text-center font-mono"
                        value={f.fisico}
                        onChange={(e) => cambiarFisico(f, e.target.value)}
                        aria-invalid={!!f.errorCantidad}
                      />
                    </td>
                    <td className={cn("px-3 py-3", f.unidades > 0 && "bg-red-100/70")}>
                      <Input
                        ref={(el) => {
                          if (el) ajusteRefs.current.set(f.id_producto, el);
                          else ajusteRefs.current.delete(f.id_producto);
                        }}
                        inputMode="numeric"
                        aria-label={`Ajuste de ${f.producto.nombre}`}
                        className={cn(
                          "mx-auto w-20 text-center font-mono",
                          f.unidades > 0 && "border-red-200 bg-red-50 font-semibold text-danger",
                        )}
                        value={f.ajuste}
                        onChange={(e) => cambiarAjuste(f, e.target.value)}
                        aria-invalid={!!f.errorCantidad}
                      />
                      {f.errorCantidad && (
                        <p className="mt-1 max-w-48 text-xs text-danger">{f.errorCantidad}</p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Select
                        aria-label={`Motivo de ${f.producto.nombre}`}
                        className="min-w-40"
                        value={f.motivo}
                        onChange={(e) => actualizar(f.id_producto, { motivo: e.target.value })}
                        aria-invalid={mostrarMotivo}
                      >
                        <option value="">Selecciona…</option>
                        {MOTIVOS_MERMA.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </Select>
                      {mostrarMotivo && (
                        <p className="mt-1 max-w-48 text-xs text-danger">{f.errorMotivo}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono whitespace-nowrap">
                      {formatSoles(f.producto.costo_unitario)}
                      {f.producto.costo_origen === "promedio" ? (
                        <div
                          className="font-sans text-[11px] text-muted"
                          title={textoCostoPromedio(f.producto.proveedores_count)}
                        >
                          promedio · {f.producto.proveedores_count} prov.
                        </div>
                      ) : (
                        <div
                          className="font-sans text-[11px] text-muted"
                          title="El producto no tiene proveedores asociados"
                        >
                          precio de venta
                        </div>
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-3 text-right font-mono font-semibold whitespace-nowrap",
                        f.unidades > 0 && !f.errorCantidad ? "text-danger" : "text-muted",
                      )}
                    >
                      {f.unidades > 0 && !f.errorCantidad ? perdidaTexto(f.perdida) : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => quitar(f.id_producto)}
                        className="grid size-8 place-items-center rounded-md bg-danger text-white hover:bg-red-700"
                        aria-label={`Quitar ${f.producto.nombre}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(intentoConfirmar && hayErrorStock) || (sinVariacion > 0 && afectadas.length > 0) ? (
          <div className="space-y-2 border-t border-border p-4">
            {intentoConfirmar && hayErrorStock && <Alert tone="danger">{MENSAJE_MERMA_STOCK}</Alert>}
            {sinVariacion > 0 && afectadas.length > 0 && (
              <p className="text-xs text-muted">
                {sinVariacion === 1 ? "1 producto tiene" : `${sinVariacion} productos tienen`} ajuste 0
                y se ignorará{sinVariacion === 1 ? "" : "n"} al confirmar.
              </p>
            )}
          </div>
        ) : null}
      </Card>

      {/* Resumen, reglas y observaciones */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <BarChart3 className="size-5 text-navy" />
              <h2 className="text-base font-semibold text-navy">Resumen de esta merma</h2>
            </div>
            <dl className="space-y-3 text-sm" aria-live="polite">
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Total productos:</dt>
                <dd className="font-mono font-semibold text-slate-900">{afectadas.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="font-medium text-slate-700">Total cantidad mermada:</dt>
                <dd className="font-mono font-semibold text-danger">
                  {totalUnidades > 0 ? `−${totalUnidades}` : 0} und.
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <dt className="text-base font-semibold text-slate-900">Total pérdida:</dt>
                <dd className="font-mono text-2xl font-bold text-danger">
                  {perdidaTexto(totalPerdida)}
                </dd>
              </div>
            </dl>
          </Card>

          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="mb-2 flex items-center gap-2 font-semibold">
              <AlertTriangle className="size-4" /> Importante
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              <li>Debe seleccionar un motivo para cada producto.</li>
              <li>No se permite registrar cantidades positivas.</li>
              <li>La cantidad a mermar no puede ser mayor al stock teórico.</li>
              <li>Los productos con ajuste 0 no se registran.</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex-1 p-5">
            <label
              htmlFor="observaciones"
              className="mb-1.5 block text-sm font-medium text-slate-800"
            >
              Observaciones
            </label>
            <Textarea
              id="observaciones"
              maxLength={500}
              className="min-h-28"
              placeholder="Describe las circunstancias de la merma…"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
            <p className="mt-2 text-xs text-muted">Responsable: {usuario}</p>
          </Card>

          <div className="flex flex-wrap justify-end gap-3">
            <Button
              variant="secondary"
              onClick={limpiar}
              disabled={calculadas.length === 0 && !observaciones}
            >
              <RotateCcw className="size-4" /> Limpiar formulario
            </Button>
            <Button onClick={abrirConfirmacion} disabled={calculadas.length === 0}>
              <Check className="size-4" /> Confirmar Ajuste
            </Button>
          </div>
        </div>
      </div>

      {confirmando && (
        <Modal
          titulo="Confirmar merma"
          onClose={cerrarConfirmacion}
          maxAncho="max-w-2xl"
          footer={
            <>
              <Button variant="secondary" onClick={cerrarConfirmacion} disabled={enviando}>
                <X className="size-4" /> Cancelar o Regresar
              </Button>
              <Button onClick={aplicar} disabled={enviando}>
                <Check className="size-4" /> {enviando ? "Aplicando…" : "Sí, aplicar al Kardex"}
              </Button>
            </>
          }
        >
          <div className="mb-4 flex flex-col items-center gap-2 text-center">
            <CircleAlert className="size-9 text-navy" />
            <p className="text-slate-700">¿Está seguro de aplicar la merma con el siguiente detalle?</p>
          </div>

          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-3 py-2 font-medium">Producto</th>
                  <th className="px-3 py-2 font-medium">Motivo</th>
                  <th className="px-3 py-2 text-center font-medium">Cantidad</th>
                  <th
                    className="px-3 py-2 text-right font-medium"
                    title="Promedio de los precios de compra de todos los proveedores del producto"
                  >
                    Costo unitario
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Total pérdida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {afectadas.map((f) => (
                  <tr key={f.id_producto}>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">{f.producto.nombre}</div>
                      <div className="text-xs text-muted">{f.producto.capacidad}</div>
                    </td>
                    <td className="px-3 py-2">{f.motivo}</td>
                    <td className="px-3 py-2 text-center font-mono text-danger">−{f.unidades}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {formatSoles(f.producto.costo_unitario)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{perdidaTexto(f.perdida)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50">
                <tr className="border-t border-border">
                  <td colSpan={2} className="px-3 py-3 text-right font-semibold text-slate-900">
                    {afectadas.length} {afectadas.length === 1 ? "producto" : "productos"}
                  </td>
                  <td className="px-3 py-3 text-center font-mono font-semibold text-danger">
                    −{totalUnidades}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-slate-900">Pérdida total:</td>
                  <td className="px-3 py-3 text-right font-mono text-base font-bold text-danger">
                    {perdidaTexto(totalPerdida)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="mt-3 text-xs text-muted">
            El costo unitario es el promedio de los precios de compra de todos los
            proveedores de cada producto; sin proveedores, se usa su precio de venta.
          </p>

          {sinVariacion > 0 && (
            <p className="mt-3 text-xs text-muted">
              {sinVariacion === 1 ? "1 producto" : `${sinVariacion} productos`} sin variación no se
              registrará{sinVariacion === 1 ? "" : "n"}.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}