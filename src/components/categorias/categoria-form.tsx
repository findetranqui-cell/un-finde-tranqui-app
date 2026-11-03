"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { categoriaSchema, type CategoriaFormInput, type CategoriaInput } from "@/lib/validations";
import { avisarCamposPendientes, marcarErroresDelServidor } from "@/lib/notificaciones";
import { Field, FormSection, Input } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const VACIO: CategoriaFormInput = {
  nombre: "",
  descripcion: "",
  estado: "activo",
};

/**
 * UT-9 (registrar) y UT-11 (modificar): mismo formulario, distinto modo.
 *
 * El estado ya no se edita aquí: solo cambia por el flujo de baja /
 * reactivación desde la tabla (`PATCH /api/categorias/:id`). Se mantiene
 * un `<input type="hidden">` para que RHF y el resolver de Zod tengan
 * siempre un valor en `estado`, y el endpoint PUT lo ignora porque usa
 * `categoriaUpdateSchema` (sin `estado`).
 */
export function CategoriaForm({
  categoria,
  idCategoria,
  onGuardado,
  onCancel,
}: {
  categoria?: CategoriaInput;
  idCategoria?: number;
  onGuardado?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const editando = idCategoria !== undefined;

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CategoriaFormInput, unknown, CategoriaInput>({
    resolver: zodResolver(categoriaSchema),
    defaultValues: categoria ? { ...categoria, descripcion: categoria.descripcion ?? "" } : VACIO,
    mode: "onTouched", // valida en línea al salir de cada campo
  });

  async function onSubmit(values: CategoriaInput) {
    try {
      const res = await fetch(editando ? `/api/categorias/${idCategoria}` : "/api/categorias", {
        method: editando ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 400 con detalles: el servidor rechazó campos concretos → se marcan en rojo
        if (res.status === 400 && marcarErroresDelServidor(json.detalles, setError)) {
          toast.warning("Revisa los datos de la categoría", { description: json.error });
          return;
        }
        // 409: nombre repetido → se marca en el campo Nombre
        if (res.status === 409) {
          setError("nombre", { type: "server", message: json.error ?? "Ya existe una categoría con ese nombre" }, { shouldFocus: true });
          toast.warning("Ya existe una categoría con ese nombre", { description: "Usa un nombre distinto." });
          return;
        }
        toast.error(editando ? "Categoría no actualizada" : "Categoría no registrada", {
          description: json.error ?? `Error ${res.status} al guardar la categoría`,
        });
        return;
      }
      toast.success(json.mensaje ?? "Categoría guardada");
      if (onGuardado) onGuardado();
      else router.push("/categorias");
      router.refresh();
    } catch {
      toast.error("No se pudo conectar con el servidor");
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit(onSubmit, avisarCamposPendientes)} noValidate className="space-y-8">
        <FormSection title="Datos de la categoría">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre" htmlFor="nombre" required error={errors.nombre?.message}>
              <Input id="nombre" placeholder="Ej: Vino" aria-invalid={!!errors.nombre} {...register("nombre")} />
            </Field>
            <div className="md:col-span-2">
              <Field
                label="Descripción"
                htmlFor="descripcion"
                error={errors.descripcion?.message}
                hint="Opcional. Ej: Vinos tintos, blancos y rosados."
              >
                <Input id="descripcion" placeholder="Descripción breve" aria-invalid={!!errors.descripcion} {...register("descripcion")} />
              </Field>
            </div>
          </div>
          {/*
            El estado no se edita desde el formulario. Solo cambia por el
            flujo de baja / reactivación (PATCH). Este hidden mantiene el
            valor para que Zod y RHF no fallen, y el PUT lo ignora porque
            usa `categoriaUpdateSchema` (sin `estado`).
          */}
          <input type="hidden" {...register("estado")} />
        </FormSection>

        <div className="flex justify-end gap-3 border-t border-border pt-6">
          {onCancel ? (
            <Button variant="secondary" type="button" onClick={onCancel}>Cancelar</Button>
          ) : (
            <LinkButton href="/categorias" variant="secondary">Cancelar</LinkButton>
          )}
          {/* UT-11: en edición no se envía si no hubo cambios */}
          <Button type="submit" disabled={isSubmitting || (editando && !isDirty)}>
            {isSubmitting ? "Guardando…" : editando ? "Guardar cambios" : "Guardar categoría"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
