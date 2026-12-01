import { nivelStock } from "@/shared/utils";
import { StatusPill } from "./status-pill";

export function StockPill({ actual, minimo }: { actual: number; minimo: number }) {
  const nivel = nivelStock(actual, minimo);
  if (nivel === "critico") return <StatusPill tone="danger">Crítico</StatusPill>;
  if (nivel === "bajo") return <StatusPill tone="warning">Stock bajo</StatusPill>;
  return <StatusPill tone="success">Disponible</StatusPill>;
}

export function EstadoPill({ estado }: { estado: "activo" | "inactivo" }) {
  return estado === "activo" ? (
    <StatusPill tone="success">Activo</StatusPill>
  ) : (
    <StatusPill tone="neutral">Inactivo</StatusPill>
  );
}
