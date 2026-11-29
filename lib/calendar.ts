import { getCached, getStaleCached, setCached } from "./cache";
import type {
  CalendarResponse,
  EconomicEvent,
  EconomicEventCategory,
  EconomicEventImpact,
} from "./types";

const CALENDAR_CACHE_KEY = "calendar:economic";
const CALENDAR_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

interface IbgeCalendarItem {
  id: number;
  titulo: string;
  nome_produto?: string;
  data_divulgacao: string;
  url?: string;
}

interface IbgeCalendarPayload {
  items?: IbgeCalendarItem[];
}

/**
 * Converte data do IBGE ("DD/MM/YYYY HH:mm:ss") para ISO UTC aproximando BRT (-03:00).
 */
export function parseIbgeDate(raw: string): {
  dateIso: string;
  timeLabel: string;
} | null {
  const match = raw
    .trim()
    .match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (!match) return null;
  const [, dd, mm, yyyy, hh = "09", min = "00"] = match;
  const iso = `${yyyy}-${mm}-${dd}T${hh}:${min}:00-03:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    dateIso: parsed.toISOString(),
    timeLabel: `${hh}:${min} BRT`,
  };
}

function classifyIbgeEvent(
  title: string
): { category: EconomicEventCategory; impact: EconomicEventImpact } | null {
  const lower = title.toLowerCase();
  if (lower.includes("ipca") || lower.includes("inpc")) {
    return {
      category: "inflacao",
      impact: lower.includes("ipca") ? "alto" : "medio",
    };
  }
  if (lower.includes("contas nacionais") || lower.includes("pib")) {
    return { category: "macro", impact: "alto" };
  }
  if (
    lower.includes("levantamento sistemático da produção agrícola") ||
    lower.includes("lspa") ||
    lower.includes("abate de animais") ||
    lower.includes("safra")
  ) {
    return { category: "agro", impact: "medio" };
  }
  if (
    lower.includes("pesquisa industrial mensal") ||
    lower.includes("pesquisa mensal de comércio") ||
    lower.includes("pesquisa mensal de serviços") ||
    lower.includes("pnad contínua")
  ) {
    return { category: "macro", impact: "medio" };
  }
  return null;
}

function simplifyIbgeTitle(rawTitle: string): string {
  const lower = rawTitle.toLowerCase();
  if (lower.includes("ipca-15")) return "IPCA-15 (Prévia da Inflação)";
  if (lower.includes("ipca")) return "IPCA (Inflação Oficial)";
  if (lower.includes("contas nacionais")) return "PIB Trimestral (Contas Nacionais)";
  if (lower.includes("levantamento sistemático da produção agrícola")) {
    return "LSPA — Safra Agrícola";
  }
  if (lower.includes("abate de animais")) return "Produção Pecuária e Abate";
  if (lower.includes("pesquisa industrial mensal")) return "Produção Industrial (PIM)";
  if (lower.includes("pesquisa mensal de comércio")) return "Vendas no Varejo (PMC)";
  if (lower.includes("pesquisa mensal de serviços")) return "Volume de Serviços (PMS)";
  if (lower.includes("pnad contínua")) return "Desemprego (PNAD Contínua)";
  return rawTitle.length > 52 ? `${rawTitle.slice(0, 49)}...` : rawTitle;
}

/**
 * Gera os eventos recorrentes oficiais com calendário público conhecido:
 * - Relatório Focus (BCB): toda segunda-feira, 08:25 BRT
 * - Estoques de Petróleo (EIA): toda quarta-feira, 12:30 BRT
 * - Reuniões programadas Copom (BCB), FOMC (Fed), WASDE (USDA) e Conab Safra.
 */
export function buildOfficialRecurringEvents(now: Date): EconomicEvent[] {
  const events: EconomicEvent[] = [];
  const startDay = new Date(now);
  startDay.setUTCHours(0, 0, 0, 0);

  // Eventos semanais oficiais nos próximos 28 dias (Focus BCB e EIA Petróleo)
  for (let offset = 0; offset <= 28; offset += 1) {
    const d = new Date(startDay);
    d.setUTCDate(startDay.getUTCDate() + offset);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const dow = d.getUTCDay();

    if (dow === 1) {
      events.push({
        id: `bcb-focus-${yyyy}-${mm}-${dd}`,
        title: "Boletim Focus (Expectativas de Mercado)",
        institution: "BCB",
        country: "BR",
        category: "macro",
        impact: "medio",
        dateIso: new Date(`${yyyy}-${mm}-${dd}T08:25:00-03:00`).toISOString(),
        timeLabel: "08:25 BRT",
        sourceType: "recurring",
        url: "https://www.bcb.gov.br/publicacoes/focus",
      });
    }

    if (dow === 3) {
      events.push({
        id: `eia-oil-${yyyy}-${mm}-${dd}`,
        title: "Estoques Semanais de Petróleo",
        institution: "EIA",
        country: "US",
        category: "energia",
        impact: "alto",
        dateIso: new Date(`${yyyy}-${mm}-${dd}T12:30:00-03:00`).toISOString(),
        timeLabel: "12:30 BRT",
        sourceType: "recurring",
        url: "https://www.eia.gov/petroleum/supply/weekly/",
      });
    }
  }

  // Datas oficiais de decisões de juros e relatórios agrícolas (2026–2027)
  const fixedSchedule: Array<{
    date: string;
    time: string;
    title: string;
    institution: string;
    country: "BR" | "US";
    category: EconomicEventCategory;
    impact: EconomicEventImpact;
    url: string;
  }> = [
    {
      date: "2026-12-09",
      time: "18:30",
      title: "Decisão da Taxa Selic (Copom)",
      institution: "BCB",
      country: "BR",
      category: "juros",
      impact: "alto",
      url: "https://www.bcb.gov.br/controleinflacao/calendariocopom",
    },
    {
      date: "2026-12-10",
      time: "14:00",
      title: "Relatório WASDE (Oferta e Demanda Agrícola)",
      institution: "USDA",
      country: "US",
      category: "agro",
      impact: "alto",
      url: "https://www.usda.gov/oce/commodity/wasde",
    },
    {
      date: "2026-12-10",
      time: "09:00",
      title: "Levantamento da Safra de Grãos",
      institution: "Conab",
      country: "BR",
      category: "agro",
      impact: "alto",
      url: "https://www.conab.gov.br/info-agro/safras/graos",
    },
    {
      date: "2026-12-16",
      time: "16:00",
      title: "Decisão de Juros dos EUA (FOMC)",
      institution: "Fed",
      country: "US",
      category: "juros",
      impact: "alto",
      url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
    },
    {
      date: "2027-01-12",
      time: "14:00",
      title: "Relatório WASDE (Oferta e Demanda Agrícola)",
      institution: "USDA",
      country: "US",
      category: "agro",
      impact: "alto",
      url: "https://www.usda.gov/oce/commodity/wasde",
    },
    {
      date: "2027-01-14",
      time: "09:00",
      title: "Levantamento da Safra de Grãos",
      institution: "Conab",
      country: "BR",
      category: "agro",
      impact: "alto",
      url: "https://www.conab.gov.br/info-agro/safras/graos",
    },
    {
      date: "2027-01-27",
      time: "18:30",
      title: "Decisão da Taxa Selic (Copom)",
      institution: "BCB",
      country: "BR",
      category: "juros",
      impact: "alto",
      url: "https://www.bcb.gov.br/controleinflacao/calendariocopom",
    },
    {
      date: "2027-01-27",
      time: "16:00",
      title: "Decisão de Juros dos EUA (FOMC)",
      institution: "Fed",
      country: "US",
      category: "juros",
      impact: "alto",
      url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
    },
  ];

  for (const item of fixedSchedule) {
    events.push({
      id: `sched-${item.institution.toLowerCase()}-${item.date}`,
      title: item.title,
      institution: item.institution,
      country: item.country,
      category: item.category,
      impact: item.impact,
      dateIso: new Date(`${item.date}T${item.time}:00-03:00`).toISOString(),
      timeLabel: `${item.time} BRT`,
      sourceType: "confirmed",
      url: item.url,
    });
  }

  return events;
}

async function fetchIbgeCalendarEvents(now: Date): Promise<EconomicEvent[]> {
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const yyyy = now.getUTCFullYear();
  const url = `https://servicodados.ibge.gov.br/api/v3/calendario/?de=${mm}-${dd}-${yyyy}&qtd=50`;

  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(7_000),
  });

  if (!response.ok) {
    throw new Error(`IBGE Calendário retornou HTTP ${response.status}`);
  }

  const payload = (await response.json()) as IbgeCalendarPayload;
  const items = payload.items ?? [];
  const events: EconomicEvent[] = [];

  for (const item of items) {
    const rawTitle = item.nome_produto || item.titulo || "";
    const classification = classifyIbgeEvent(rawTitle);
    if (!classification) continue;

    const parsedDate = parseIbgeDate(item.data_divulgacao);
    if (!parsedDate) continue;

    events.push({
      id: `ibge-${item.id}`,
      title: simplifyIbgeTitle(rawTitle),
      institution: "IBGE",
      country: "BR",
      category: classification.category,
      impact: classification.impact,
      dateIso: parsedDate.dateIso,
      timeLabel: parsedDate.timeLabel,
      sourceType: "api",
      url: item.url || "https://www.ibge.gov.br/calendario-indicadores-novoportal.html",
    });
  }

  return events;
}

/**
 * Agenda econômica consolidada: API oficial do IBGE + calendário oficial recorrente
 * (BCB Focus/Copom, Fed FOMC, USDA WASDE, Conab, EIA Petróleo).
 */
export async function fetchEconomicCalendar(
  now: Date = new Date()
): Promise<CalendarResponse> {
  const cached = getCached<CalendarResponse>(CALENDAR_CACHE_KEY);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const scheduleEvents = buildOfficialRecurringEvents(now);
  let ibgeEvents: EconomicEvent[] = [];
  let ibgeFailed = false;
  let ibgeError = "";

  try {
    ibgeEvents = await fetchIbgeCalendarEvents(now);
  } catch (error) {
    ibgeFailed = true;
    ibgeError = error instanceof Error ? error.message : "Erro IBGE";
  }

  const minMs = now.getTime() - 12 * 60 * 60 * 1000; // inclui eventos do dia
  const maxMs = now.getTime() + 45 * 24 * 60 * 60 * 1000; // próximos 45 dias

  const merged = [...ibgeEvents, ...scheduleEvents]
    .filter((ev) => {
      const ms = new Date(ev.dateIso).getTime();
      return !Number.isNaN(ms) && ms >= minMs && ms <= maxMs;
    })
    .sort(
      (a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime()
    )
    .slice(0, 8);

  if (merged.length === 0) {
    const stale = getStaleCached<CalendarResponse>(CALENDAR_CACHE_KEY);
    if (stale && stale.events.length > 0) {
      return {
        ...stale,
        freshness: "stale",
        fromCache: true,
        warning: `Agenda econômica em cache desde ${stale.updatedAt}`,
      };
    }
    return {
      events: [],
      updatedAt: now.toISOString(),
      source: "unavailable",
      status: "unavailable",
      freshness: "unknown",
      fromCache: false,
      requested: 2,
      received: 0,
      missing: 2,
      warning: "Nenhum evento econômico disponível para os próximos dias.",
    };
  }

  const result: CalendarResponse = {
    events: merged,
    updatedAt: now.toISOString(),
    source: ibgeFailed ? "schedule" : "ibge+schedule",
    status: ibgeFailed ? "partial" : "success",
    freshness: "closing",
    fromCache: false,
    requested: 2,
    received: ibgeFailed ? 1 : 2,
    missing: ibgeFailed ? 1 : 0,
    warning: ibgeFailed
      ? `Calendário IBGE indisponível (${ibgeError}); exibindo agenda oficial programada.`
      : undefined,
  };

  setCached(CALENDAR_CACHE_KEY, result, CALENDAR_TTL_MS);
  return result;
}
