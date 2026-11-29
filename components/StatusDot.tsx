import { formatBrasiliaTime } from "@/lib/format";
import type { DataStatus } from "@/lib/types";

const STATUS_META: Record<
  DataStatus,
  { label: string; dotClass: string; hint: string }
> = {
  live: {
    label: "Atualizado",
    dotClass: "bg-emerald-400",
    hint: "Cotação recente da fonte (sem garantia contratual de tempo real)",
  },
  delayed: {
    label: "Atraso ~15 min",
    dotClass: "bg-amber-400",
    hint: "Fonte com atraso de cerca de 15 minutos durante o pregão",
  },
  close: {
    label: "Fechamento",
    dotClass: "bg-zinc-400",
    hint: "Último preço de fechamento (mercado fechado)",
  },
  cache: {
    label: "Cache",
    dotClass: "bg-sky-400",
    hint: "Última cotação válida guardada em memória; fonte indisponível agora",
  },
  unavailable: {
    label: "Indisponível",
    dotClass: "bg-rose-500",
    hint: "Sem cotação válida disponível",
  },
};

export interface StatusDotProps {
  status: DataStatus;
  updatedAt?: string | null;
  source?: string;
  fromCache?: boolean;
  delayNote?: string;
}

export function buildStatusTooltip({
  status,
  updatedAt,
  source,
  fromCache,
  delayNote,
}: StatusDotProps): string {
  const meta = STATUS_META[status];
  const parts: string[] = [meta.label];

  if (source) {
    parts.push(`Fonte: ${source}`);
  }

  const time = updatedAt ? formatBrasiliaTime(updatedAt) : null;
  if (time && time !== "—") {
    parts.push(`Cotação: ${time} BRT`);
  }

  if (delayNote) {
    parts.push(delayNote);
  } else {
    parts.push(meta.hint);
  }

  if (fromCache && status !== "cache") {
    parts.push("Origem: cache em memória");
  }

  return parts.join(" · ");
}

export function StatusDot(props: StatusDotProps) {
  const meta = STATUS_META[props.status];
  const title = buildStatusTooltip(props);

  return (
    <span
      title={title}
      aria-label={title}
      className="inline-flex items-center justify-center w-3 shrink-0"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
    </span>
  );
}
