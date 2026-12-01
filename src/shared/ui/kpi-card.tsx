import { Card } from "./card";
import { cn } from "@/shared/utils";

/** Tarjeta de indicador: valor destacado, etiqueta y nota/variación. */
export function KpiCard({
  label,
  value,
  note,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "neutral" | "success" | "warning" | "danger";
  icon?: React.ReactNode;
}) {
  const noteColor = {
    neutral: "text-muted",
    success: "text-success",
    warning: "text-warning",
    danger: "text-danger",
  }[tone];

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <p className="mt-2 font-mono text-2xl font-semibold text-navy">{value}</p>
      {note && <p className={cn("mt-1 text-xs font-medium", noteColor)}>{note}</p>}
    </Card>
  );
}
