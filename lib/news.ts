import { createHash } from "node:crypto";
import { getCached, getStaleCached, setCached } from "./cache";
import { resolveQueryStatus } from "./status";
import type { NewsItem, NewsResponse, NewsTopic } from "./types";

const NEWS_CACHE_KEY = "news:market";
const NEWS_TTL_MS = 10 * 60 * 1000; // 10 minutos

const GOOGLE_NEWS_MARKET_RSS =
  "https://news.google.com/rss/search?q=dolar+OR+selic+OR+copom+OR+soja+OR+milho+OR+petroleo+OR+commodities+when:3d&hl=pt-BR&gl=BR&ceid=BR:pt-419";
const G1_ECONOMIA_RSS = "https://g1.globo.com/rss/g1/economia/";
const IBGE_NEWS_URL =
  "https://servicodados.ibge.gov.br/api/v3/noticias/?qtd=8&tipo=noticia";

interface IbgeNewsEntry {
  id: number;
  titulo: string;
  data_publicacao: string;
  link: string;
}

interface IbgeNewsPayload {
  items?: IbgeNewsEntry[];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyNewsTopic(title: string): NewsTopic {
  const lower = title.toLowerCase();
  if (
    lower.includes("dólar") ||
    lower.includes("dolar") ||
    lower.includes("câmbio") ||
    lower.includes("cambio") ||
    lower.includes("euro") ||
    lower.includes("real ")
  ) {
    return "Câmbio";
  }
  if (
    lower.includes("selic") ||
    lower.includes("copom") ||
    lower.includes("juros") ||
    lower.includes("fed") ||
    lower.includes("fomc") ||
    lower.includes("banco central")
  ) {
    return "Juros";
  }
  if (
    lower.includes("soja") ||
    lower.includes("milho") ||
    lower.includes("safra") ||
    lower.includes("café") ||
    lower.includes("cafe") ||
    lower.includes("boi") ||
    lower.includes("agro") ||
    lower.includes("grão") ||
    lower.includes("trigo") ||
    lower.includes("açúcar")
  ) {
    return "Agro";
  }
  if (
    lower.includes("petróleo") ||
    lower.includes("petroleo") ||
    lower.includes("brent") ||
    lower.includes("opep") ||
    lower.includes("diesel") ||
    lower.includes("combustível") ||
    lower.includes("energia") ||
    lower.includes("gás")
  ) {
    return "Energia";
  }
  return "Macro";
}

function isRelevantToMarket(title: string): boolean {
  const lower = title.toLowerCase();
  const keywords = [
    "dólar",
    "dolar",
    "câmbio",
    "cambio",
    "selic",
    "copom",
    "juros",
    "ipca",
    "inflação",
    "inflacao",
    "pib",
    "fed",
    "petróleo",
    "petroleo",
    "brent",
    "commodit",
    "soja",
    "milho",
    "café",
    "cafe",
    "safra",
    "agro",
    "ibovespa",
    "bolsa",
    "focus",
    "indústria",
    "industria",
    "exporta",
    "importa",
    "tarifa",
    "ouro",
    "minério",
  ];
  return keywords.some((kw) => lower.includes(kw));
}

export function parseRssItems(xml: string, fallbackSource: string): NewsItem[] {
  const items: NewsItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null = itemRegex.exec(xml);

  while (match !== null) {
    const block = match[1] ?? "";
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "";
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? "";
    const rawPubDate =
      block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "";
    const rawSource =
      block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? "";

    let title = decodeXmlEntities(rawTitle);
    const link = decodeXmlEntities(rawLink);
    let source = decodeXmlEntities(rawSource) || fallbackSource;

    // Google News costuma concatenar "Título - Nome da Fonte"
    if (!rawSource && title.includes(" - ")) {
      const idx = title.lastIndexOf(" - ");
      if (idx > 20) {
        source = title.slice(idx + 3).trim();
        title = title.slice(0, idx).trim();
      }
    }

    const parsedDate = new Date(decodeXmlEntities(rawPubDate));
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    if (title && link) {
      const hash = createHash("sha256").update(link).digest("hex").slice(0, 16);
      items.push({
        id: `rss-${hash}`,
        title,
        source,
        topic: classifyNewsTopic(title),
        publishedAt,
        url: link,
      });
    }

    match = itemRegex.exec(xml);
  }

  return items;
}

async function fetchRssFeed(
  url: string,
  fallbackSource: string
): Promise<NewsItem[]> {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) {
    throw new Error(`Feed ${fallbackSource} retornou HTTP ${response.status}`);
  }
  const xml = await response.text();
  return parseRssItems(xml, fallbackSource);
}

async function fetchIbgeNews(): Promise<NewsItem[]> {
  const response = await fetch(IBGE_NEWS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) {
    throw new Error(`IBGE Notícias retornou HTTP ${response.status}`);
  }
  const payload = (await response.json()) as IbgeNewsPayload;
  return (payload.items ?? [])
    .filter((item) => item.titulo && item.link && isRelevantToMarket(item.titulo))
    .map((item) => {
      const match = item.data_publicacao.match(
        /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/
      );
      const publishedAt = match
        ? new Date(
            `${match[3]}-${match[2]}-${match[1]}T${match[4]}:${match[5]}:00-03:00`
          ).toISOString()
        : new Date().toISOString();

      return {
        id: `ibge-news-${item.id}`,
        title: item.titulo.trim(),
        source: "Agência IBGE",
        topic: classifyNewsTopic(item.titulo),
        publishedAt,
        url: item.link,
      };
    });
}

/**
 * Feed de notícias econômicas contextualizadas (RSS + Agência IBGE).
 * Nunca retorna notícias fictícias quando as fontes falham.
 */
export async function fetchMarketNews(
  now: Date = new Date()
): Promise<NewsResponse> {
  const cached = getCached<NewsResponse>(NEWS_CACHE_KEY);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const requested = 3;
  const [googleRes, g1Res, ibgeRes] = await Promise.allSettled([
    fetchRssFeed(GOOGLE_NEWS_MARKET_RSS, "Google Notícias"),
    fetchRssFeed(G1_ECONOMIA_RSS, "g1 Economia"),
    fetchIbgeNews(),
  ]);

  let rssOk = false;
  let ibgeOk = false;
  const all: NewsItem[] = [];

  if (googleRes.status === "fulfilled" && googleRes.value.length > 0) {
    rssOk = true;
    all.push(...googleRes.value);
  }
  if (g1Res.status === "fulfilled" && g1Res.value.length > 0) {
    rssOk = true;
    all.push(...g1Res.value.filter((item) => isRelevantToMarket(item.title)));
  }
  if (ibgeRes.status === "fulfilled") {
    ibgeOk = true;
    all.push(...ibgeRes.value);
  }

  const sourcesReceived =
    (googleRes.status === "fulfilled" ? 1 : 0) +
    (g1Res.status === "fulfilled" ? 1 : 0) +
    (ibgeRes.status === "fulfilled" ? 1 : 0);

  // Deduplica por título normalizado e ordena do mais recente para o mais antigo
  const seen = new Set<string>();
  const deduped = all
    .sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    )
    .filter((item) => {
      const key = item.title.toLowerCase().slice(0, 48);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);

  if (deduped.length === 0) {
    const stale = getStaleCached<NewsResponse>(NEWS_CACHE_KEY);
    if (stale && stale.items.length > 0) {
      return {
        ...stale,
        freshness: "stale",
        fromCache: true,
        warning: `Notícias em cache desde ${stale.updatedAt}`,
      };
    }

    return {
      items: [],
      updatedAt: now.toISOString(),
      source: "unavailable",
      status: sourcesReceived === 0 ? "error" : "unavailable",
      freshness: "unknown",
      fromCache: false,
      requested,
      received: sourcesReceived,
      missing: Math.max(0, requested - sourcesReceived),
      warning: "Feed de notícias econômicas indisponível no momento.",
    };
  }

  const source: NewsResponse["source"] =
    rssOk && ibgeOk ? "rss+ibge" : rssOk ? "rss" : "ibge";

  const missing = Math.max(0, requested - sourcesReceived);
  const result: NewsResponse = {
    items: deduped,
    updatedAt: now.toISOString(),
    source,
    status: resolveQueryStatus(requested, sourcesReceived),
    freshness: "delayed",
    fromCache: false,
    requested,
    received: sourcesReceived,
    missing,
    warning:
      missing > 0
        ? `Notícias com cobertura parcial (${sourcesReceived} de ${requested} fontes ativas).`
        : undefined,
  };

  setCached(NEWS_CACHE_KEY, result, NEWS_TTL_MS);
  return result;
}
