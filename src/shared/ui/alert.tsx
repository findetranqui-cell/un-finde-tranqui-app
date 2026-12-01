import { AlertTriangle, Info, CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/shared/utils";

type Tone = "warning" | "danger" | "info" | "success";

const styles: Record<Tone, string> = {
  warning: "border-warning bg-amber-50 text-amber-900",
  danger: "border-danger bg-red-50 text-red-900",
  info: "border-info bg-sky-50 text-sky-900",
  success: "border-success bg-emerald-50 text-emerald-900",
};

const icons = {
  warning: AlertTriangle,
  danger: CircleAlert,
  info: Info,
  success: CircleCheck,
};

/** Mensaje de alerta con barra lateral de color y fondo tenue (guía de estilos). */
export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const Icon = icons[tone];
  return (
    <div
      role="status"
      className={cn("flex gap-3 rounded-md border-l-4 px-4 py-3 text-sm", styles[tone], className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : undefined}>{children}</div>}
      </div>
    </div>
  );
}
