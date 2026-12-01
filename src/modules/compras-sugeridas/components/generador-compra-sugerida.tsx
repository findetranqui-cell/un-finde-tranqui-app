"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import type { ProveedorConSugerencias, SugerenciaCompra } from "@/modules/compras-sugeridas/compras-sugeridas.types";
import { formatSoles } from "@/shared/utils";
import { Field, FormSection, Input, Select } from "@/shared/ui/field";
import { Button, LinkButton } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { Alert } from "@/shared/ui/alert";
import { EmptyState } from "@/shared/ui/empty-state";
import { FilaSugerencia } from "./fila-sugerencia";

/**
 * Generador de compra sugerida (UT-247).
 *
 * Flujo:
 *   1) El admin elige un periodo. Al cambiarlo se vuelven a consultar los
 *      proveedores con sugerencias y se limpia la selección.
 *   2) El primero de la lista se preselecciona automáticamente (la RPC los
 *      devuelve ordenados por número de productos sugeridos desc, así que el
 *      "proveedor que más urge reponer" queda primero).
 *   3) Al elegir proveedor se cargan sus productos sugeridos. Todos vienen
 *      marcados con la cantidad sugerida y el precio de referencia, para que
 *      el admin solo ajuste lo que no le sirva.
 *   4) Al confirmar se envía POST /api/entradas con tipo_documento="otro"
 *      (compra sin comprobante físico). La RPC registrar_entrada se encarga
 *      de stock, movimientos y auditoría.
 *
 * Las consultas de sugerencias son SOLO LECTURA; ningún clic modifica stock
 * hasta que se confirma el submit final.
 */
export function GeneradorCompraSugerida({
  desdeInicial,
  hastaInicial,
}: {
  desdeInicial: string;
  hastaInicial: string;
}) {
  const router = useRouter();
  const hoy = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  const [desde, setDesde] = useState(desdeInicial);
  const [hasta, setHasta] = useState(hastaInicial);

  const [proveedores, setProveedores] = useState<ProveedorConSugerencias[]>([]);
  const [idProveedor, setIdProveedor] = useState<number | null>(null);
  const [sugerencias, setSugerencias] = useState<SugerenciaCompra[]>([]);

  const [seleccion, setSeleccion] = useState<Set<number>>(new Set());
  const [cantidades, setCantidades] = useState<Map<number, number>>(new Map());
  const [precios, setPrecios] = useState<Map<number, number>>(new Map());

  const [cargandoProveedores, setCargandoProveedores] = useState(false);
  const [cargandoSugerencias, setCargandoSugerencias] = useState(false);
  const [errorProveedores, setErrorProveedores] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const rangoInvalido = Boolean(desde && hasta && (desde > hasta || hasta > hoy));

  // -------------------------------------------------------------------------
  // 1) Proveedores candidatos: se recargan al cambiar el periodo.
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (rangoInvalido || !desde || !hasta) return;

    const ctrl = new AbortController();
    setCargandoProveedores(true);
    setErrorProveedores(null);

    (async () => {
      try {
        const params = new URLSearchParams({ desde, hasta });
        const res = await fetch(`/api/compras-sugeridas/sugerencias?${params}`, {
          signal: ctrl.signal,
        });
        const json: { data?: ProveedorConSugerencias[]; error?: string } = await res.json();
        if (!res.ok) throw new Error(json.error ?? "No se pudieron cargar los proveedores");
        const lista = Array.isArray(json.data) ? json.data : [];
        setProveedores(lista);

        // Mantener la selección si el proveedor sigue en la lista; si no,
        // preseleccionar el primero (la RPC ya lo deja el más urgente arriba).
        setIdProveedor((prev) => {
          if (prev !== null && lista.some((p) => p.id_proveedor === prev)) return prev;
          return lista[0]?.id_proveedor ?? null;
        });
        // Una nueva ventana invalida cualquier cantidad/precio previos.
        setSeleccion(new Set());
        setCantidades(new Map());
        setPrecios(new Map());
        setSugerencias([]);
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setErrorProveedores((e as Error).message);
          setProveedores([]);
          setIdProveedor(null);
        }
      } finally {
        if (!ctrl.signal.aborted) setCargandoProveedores(false);
      }
    })();

    return () => ctrl.abort();
  }, [desde, hasta, rangoInvalido]);

  // -------------------------------------------------------------------------
  // 2) Productos sugeridos del proveedor elegido.
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (idProveedor === null || rangoInvalido) {
      setSugerencias([]);
      return;
    }

    const ctrl = new AbortController();
    setCargandoSugerencias(true);

    (async () => {
      try {
        const params = new URLSearchParams({
          desde,
          hasta,
          id_proveedor: String(idProveedor),
        });
        const res = await fetch(`/api/compras-sugeridas/sugerencias?${params}`, {
          signal: ctrl.signal,
        });
        const json: { data?: SugerenciaCompra[]; error?: string } = await res.json();
        if (!res.ok) throw new Error(json.error ?? "No se pudieron cargar las sugerencias");
        const lista = Array.isArray(json.data) ? json.data : [];
        setSugerencias(lista);

        // Preseleccionar todo con los valores sugeridos: la HU se llama
        // "generar compra sugerida", así que el default debe ser la compra
        // completa. El usuario puede desmarcar o editar cualquier fila.
        setSeleccion(new Set(lista.map((s) => s.id_producto)));
        setCantidades(new Map(lista.map((s) => [s.id_producto, s.cantidad_sugerida])));
        setPrecios(new Map(lista.map((s) => [s.id_producto, s.precio_compra])));
      } catch (e) {
        if ((e as Error).name !== "AbortError") toast.error((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setCargandoSugerencias(false);
      }
    })();

    return () => ctrl.abort();
  }, [idProveedor, desde, hasta, rangoInvalido]);

  // -------------------------------------------------------------------------
  // Derivados
  // -------------------------------------------------------------------------
  const total = useMemo(() => {
    let suma = 0;
    for (const id of seleccion) {
      const cant = cantidades.get(id) ?? 0;
      const prec = precios.get(id) ?? 0;
      if (cant > 0 && prec > 0) suma += cant * prec;
    }
    return Math.round(suma * 100) / 100;
  }, [seleccion, cantidades, precios]);

  const proveedorActual = proveedores.find((p) => p.id_proveedor === idProveedor);

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------
  function toggleProducto(id: number) {
    setSeleccion((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });
  }

  function setCantidad(id: number, valor: number) {
    setCantidades((prev) => {
      const nuevo = new Map(prev);
      nuevo.set(id, valor);
      return nuevo;
    });
  }

  function setPrecio(id: number, valor: number) {
    setPrecios((prev) => {
      const nuevo = new Map(prev);
      nuevo.set(id, valor);
      return nuevo;
    });
  }

  function seleccionarTodos() {
    setSeleccion(new Set(sugerencias.map((s) => s.id_producto)));
  }

  function quitarTodos() {
    setSeleccion(new Set());
  }

  async function onSubmit() {
    if (idProveedor === null) {
      toast.error("Selecciona un proveedor");
      return;
    }
    if (seleccion.size === 0) {
      toast.error("Selecciona al menos un producto");
      return;
    }

    // Validación previa por fila. El backend vuelve a validar con Zod, pero
    // aquí damos un mensaje concreto indicando qué producto falla.
    const items: { id_producto: number; cantidad: number; precio_compra: number }[] = [];
    for (const s of sugerencias) {
      if (!seleccion.has(s.id_producto)) continue;
      const cant = cantidades.get(s.id_producto) ?? 0;
      const prec = precios.get(s.id_producto) ?? 0;
      if (!Number.isInteger(cant) || cant <= 0) {
        toast.error(`Cantidad inválida en "${s.nombre}": debe ser un entero mayor a 0`);
        return;
      }
      if (!Number.isFinite(prec) || prec <= 0) {
        toast.error(`Precio inválido en "${s.nombre}": debe ser mayor a 0`);
        return;
      }
      items.push({
        id_producto: s.id_producto,
        cantidad: cant,
        precio_compra: Math.round(prec * 100) / 100,
      });
    }

    setEnviando(true);
    try {
      const res = await fetch("/api/entradas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_proveedor: idProveedor,
          tipo_documento: "otro",
          fecha_documento: hoy,
          igv: 0,
          observacion: `Compra sugerida · periodo ${desde} a ${hasta}`,
          items,
        }),
      });
      const json: { data?: { id_entrada?: number }; error?: string } = await res
        .json()
        .catch(() => ({}));
      if (!res.ok) {
        toast.error("No se pudo registrar la compra", {
          description: json.error ?? `Error ${res.status}`,
        });
        setEnviando(false);
        return;
      }
      const idEntrada = json.data?.id_entrada;
      toast.success("Compra registrada", {
        description: idEntrada
          ? `Entrada #${idEntrada} creada y stock actualizado.`
          : "El stock se actualizó correctamente.",
      });
      if (idEntrada) router.push(`/entradas/${idEntrada}`);
      else router.push("/entradas");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
      setEnviando(false);
    }
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      {/* -------- Periodo -------- */}
      <Card className="p-5">
        <FormSection title="Periodo de ventas a analizar">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Desde" htmlFor="desde" required>
              <Input
                id="desde"
                type="date"
                value={desde}
                max={hoy}
                onChange={(e) => setDesde(e.target.value)}
                className="font-mono"
              />
            </Field>
            <Field label="Hasta" htmlFor="hasta" required>
              <Input
                id="hasta"
                type="date"
                value={hasta}
                max={hoy}
                onChange={(e) => setHasta(e.target.value)}
                className="font-mono"
              />
            </Field>
          </div>

          {rangoInvalido && (
            <Alert tone="warning">
              {desde > hasta
                ? 'La fecha "desde" no puede ser mayor que la fecha "hasta".'
                : 'La fecha "hasta" no puede ser futura.'}
            </Alert>
          )}

          {errorProveedores && <Alert tone="danger">{errorProveedores}</Alert>}

          {cargandoProveedores && (
            <p className="text-sm text-muted">Analizando ventas del periodo…</p>
          )}

          {!cargandoProveedores &&
            !errorProveedores &&
            !rangoInvalido &&
            proveedores.length === 0 && (
              <Alert tone="info" title="Sin sugerencias para este periodo">
                No hay productos por debajo del stock mínimo con ventas en el rango
                seleccionado. Prueba ampliar el periodo o revisar el catálogo.
              </Alert>
            )}
        </FormSection>
      </Card>

      {/* -------- Proveedor -------- */}
      {proveedores.length > 0 && !rangoInvalido && (
        <Card className="p-5">
          <FormSection title="Proveedor">
            <Field
              label="Proveedor al que se le compra"
              htmlFor="id_proveedor"
              required
              hint="Ordenados por cantidad de productos sugeridos. Cada compra se registra contra un único proveedor."
            >
              <Select
                id="id_proveedor"
                value={idProveedor ?? 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setIdProveedor(Number.isInteger(v) && v > 0 ? v : null);
                }}
              >
                {proveedores.map((p) => (
                  <option key={p.id_proveedor} value={p.id_proveedor}>
                    {p.nombre} · {p.productos_count}{" "}
                    {p.productos_count === 1 ? "producto sugerido" : "productos sugeridos"}
                  </option>
                ))}
              </Select>
            </Field>
          </FormSection>
        </Card>
      )}

      {/* -------- Tabla de sugerencias -------- */}
      {idProveedor !== null && !rangoInvalido && (
        <Card>
          <CardHeader
            title={`Productos sugeridos${proveedorActual ? ` de ${proveedorActual.nombre}` : ""}`}
            icon={<ShoppingCart className="size-4" />}
            action={
              sugerencias.length > 0 ? (
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={seleccionarTodos}>
                    Seleccionar todos
                  </Button>
                  <Button variant="secondary" onClick={quitarTodos}>
                    Quitar todos
                  </Button>
                </div>
              ) : undefined
            }
          />

          {cargandoSugerencias ? (
            <p className="p-6 text-center text-sm text-muted">Cargando productos sugeridos…</p>
          ) : sugerencias.length === 0 ? (
            <EmptyState
              icon={<ShoppingCart className="size-5" />}
              title="Sin productos para reponer"
            >
              Todos los productos de este proveedor están por encima del stock mínimo en
              este periodo.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs tracking-wide text-muted">
                  <tr>
                    <th className="w-12 px-4 py-3" aria-label="Seleccionar" />
                    <th className="px-4 py-3 font-medium uppercase">Producto</th>
                    <th className="px-4 py-3 text-right font-medium uppercase">Vendidos</th>
                    <th className="px-4 py-3 text-right font-medium uppercase">Stock</th>
                    <th className="px-4 py-3 text-right font-medium uppercase">Mínimo</th>
                    <th className="px-4 py-3 text-right font-medium uppercase">Cantidad</th>
                    <th className="px-4 py-3 text-right font-medium uppercase">Precio S/</th>
                    <th className="px-4 py-3 text-right font-medium uppercase">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sugerencias.map((s) => (
                    <FilaSugerencia
                      key={s.id_producto}
                      fila={s}
                      seleccionada={seleccion.has(s.id_producto)}
                      cantidad={cantidades.get(s.id_producto) ?? s.cantidad_sugerida}
                      precio={precios.get(s.id_producto) ?? s.precio_compra}
                      onToggle={() => toggleProducto(s.id_producto)}
                      onCantidad={(v) => setCantidad(s.id_producto, v)}
                      onPrecio={(v) => setPrecio(s.id_producto, v)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* -------- Resumen y submit -------- */}
      {sugerencias.length > 0 && !rangoInvalido && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm text-muted">
                {seleccion.size} de {sugerencias.length}{" "}
                {sugerencias.length === 1 ? "producto seleccionado" : "productos seleccionados"}
              </p>
              <p className="mt-1 text-lg font-semibold text-navy">
                Total estimado: <span className="font-mono">{formatSoles(total)}</span>
              </p>
              <p className="mt-0.5 text-xs text-muted">
                El total se recalcula en el servidor con los precios reales del momento.
              </p>
            </div>
            <div className="flex gap-3">
              <LinkButton href="/entradas" variant="secondary">
                Cancelar
              </LinkButton>
              <Button onClick={onSubmit} disabled={enviando || seleccion.size === 0}>
                {enviando ? "Registrando…" : "Registrar compra"}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
