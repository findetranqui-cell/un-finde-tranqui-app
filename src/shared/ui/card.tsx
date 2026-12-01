import { cn } from "@/shared/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-xl border border-border bg-white shadow-sm", className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  icon,
  action,
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold text-navy">
        {icon}
        {title}
      </h2>
      {action}
    </div>
  );
}
