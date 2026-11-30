export type FeijaoVarietyPrefix =
  | "feijao-carioca-p12"
  | "feijao-carioca-n8"
  | "feijao-preto-t1";

export interface FeijaoVarietyOption {
  prefix: FeijaoVarietyPrefix;
  label: string;
}

export const FEIJAO_VARIETY_OPTIONS: readonly FeijaoVarietyOption[] = [
  { prefix: "feijao-carioca-p12", label: "Feijão-Carioca P12 / Nota 9+" },
  { prefix: "feijao-carioca-n8", label: "Feijão-Carioca Notas 8 e 8,5" },
  { prefix: "feijao-preto-t1", label: "Feijão-Preto Tipo 1" },
] as const;

export interface FeijaoRegionOption {
  slug: string;
  label: string;
  aliases: readonly string[];
}

export const FEIJAO_KNOWN_REGIONS: readonly FeijaoRegionOption[] = [
  { slug: "barreiras", label: "Barreiras (BA)", aliases: ["barreiras"] },
  {
    slug: "belo-horizonte",
    label: "Belo Horizonte (MG)",
    aliases: ["belo horizonte"],
  },
  { slug: "campinas", label: "Campinas (SP)", aliases: ["campinas"] },
  {
    slug: "centro-noroeste-goiano",
    label: "Centro/Noroeste Goiano",
    aliases: ["centro/noroeste goiano", "centro noroeste goiano", "noroeste goiano"],
  },
  { slug: "curitiba", label: "Curitiba (PR)", aliases: ["curitiba"] },
  {
    slug: "distrito-federal",
    label: "Distrito Federal",
    aliases: ["distrito federal"],
  },
  { slug: "itapeva", label: "Itapeva (SP)", aliases: ["itapeva"] },
  {
    slug: "jequitinhonha-vale",
    label: "Jequitinhonha/Vale (MG)",
    aliases: ["jequitinhonha"],
  },
  { slug: "leste-de-sc", label: "Leste de SC", aliases: ["leste de sc"] },
  {
    slug: "leste-goiano",
    label: "Leste Goiano",
    aliases: ["leste goiano"],
  },
  {
    slug: "metade-sul-do-parana",
    label: "Metade Sul do Paraná",
    aliases: ["metade sul do parana", "metade sul"],
  },
  { slug: "navirai", label: "Naviraí (MS)", aliases: ["navirai"] },
  {
    slug: "nordeste-rio-grandense",
    label: "Nordeste Rio-grandense",
    aliases: ["nordeste rio-grandense", "nordeste rio grandense"],
  },
  {
    slug: "noroeste-de-minas",
    label: "Noroeste de Minas",
    aliases: ["noroeste de minas", "noroeste minas"],
  },
  {
    slug: "noroeste-do-parana",
    label: "Noroeste do Paraná",
    aliases: ["noroeste do parana", "noroeste parana"],
  },
  { slug: "norte-goiano", label: "Norte Goiano", aliases: ["norte goiano"] },
  {
    slug: "oeste-catarinense",
    label: "Oeste Catarinense",
    aliases: ["oeste catarinense"],
  },
  {
    slug: "presidente-prudente-aracatuba",
    label: "Pres. Prudente/Araçatuba",
    aliases: ["presidente prudente", "aracatuba"],
  },
  {
    slug: "primavera-do-leste",
    label: "Primavera do Leste (MT)",
    aliases: ["primavera do leste"],
  },
  {
    slug: "s-jose-do-rio-preto-rib-preto",
    label: "S.J. Rio Preto/Rib. Preto",
    aliases: ["rio preto", "rib.preto", "ribeirao preto"],
  },
  { slug: "sao-paulo", label: "São Paulo", aliases: ["sao paulo"] },
  { slug: "sorriso", label: "Sorriso (MT)", aliases: ["sorriso"] },
  { slug: "sul-goiano", label: "Sul Goiano", aliases: ["sul goiano"] },
  {
    slug: "sul-sudoeste-de-minas",
    label: "Sul/Sudoeste de Minas",
    aliases: ["sudoeste de minas"],
  },
  {
    slug: "triang-mineiro-alto-paranaiba",
    label: "Triâng. Mineiro/Alto Paranaíba",
    aliases: ["triang", "alto paranaiba", "triangulo mineiro"],
  },
] as const;

export interface ParsedFeijaoRow {
  id: string;
  variety: FeijaoVarietyPrefix;
  regionSlug: string;
  priceDate: string;
  priceBrl: number;
  sourceFile: string;
}

export interface FeijaoOcrParseResult {
  detectedVariety: FeijaoVarietyPrefix;
  rows: ParsedFeijaoRow[];
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function detectFeijaoVarietyFromOcr(
  rawText: string
): FeijaoVarietyPrefix {
  const norm = normalizeText(rawText);
  if (norm.includes("preto") || norm.includes("tipo 1")) {
    return "feijao-preto-t1";
  }
  if (
    norm.includes("notas 8") ||
    norm.includes("nota 8") ||
    norm.includes("8 e 8,5") ||
    norm.includes("8 e 8.5")
  ) {
    return "feijao-carioca-n8";
  }
  return "feijao-carioca-p12";
}

function matchRegionSlug(fragment: string): string | null {
  const norm = normalizeText(fragment);
  if (!norm) return null;

  for (const reg of FEIJAO_KNOWN_REGIONS) {
    for (const alias of reg.aliases) {
      if (norm.includes(alias)) {
        return reg.slug;
      }
    }
  }
  return null;
}

function parseDateToIso(rawDate: string): string | null {
  const match = rawDate.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const d = Number(dd);
  const m = Number(mm);
  const y = Number(yyyy);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2020 || y > 2100) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Extrai linhas de cotação (data, região e valor em R$/sc) do texto OCR
 * de um print da página de indicador de Feijão do CEPEA/CNA.
 */
export function parseCepeaFeijaoOcrText(
  rawText: string,
  sourceFile = "print"
): FeijaoOcrParseResult {
  const detectedVariety = detectFeijaoVarietyFromOcr(rawText);
  const lines = rawText.split(/\r?\n/);
  const rows: ParsedFeijaoRow[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? "").trim();
    if (!line) continue;

    // Procura data DD-MM-AAAA ou DD/MM/AAAA na linha
    const dateMatch = line.match(/(\d{2}[-/]\d{2}[-/]\d{4})/);
    if (!dateMatch?.[1]) continue;

    const priceDate = parseDateToIso(dateMatch[1]);
    if (!priceDate) continue;

    const afterDate = line.slice(
      line.indexOf(dateMatch[1]) + dateMatch[1].length
    );

    // Procura valor em R$/sc (ex.: 314,43 ou 386.67) antes do percentual
    const priceMatch = afterDate.match(/(?:^|\s)(\d{2,3}[.,]\d{2})(?:\s|$|%)/);
    if (!priceMatch?.[1]) continue;

    const priceBrl = Number(priceMatch[1].replace(",", "."));
    if (!Number.isFinite(priceBrl) || priceBrl <= 20 || priceBrl > 5000) {
      continue;
    }

    const regionPart = afterDate.slice(0, afterDate.indexOf(priceMatch[1]));
    const regionSlug = matchRegionSlug(regionPart);
    if (!regionSlug) continue;

    const dedupKey = `${detectedVariety}:${regionSlug}:${priceDate}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    rows.push({
      id: `${dedupKey}-${i}`,
      variety: detectedVariety,
      regionSlug,
      priceDate,
      priceBrl,
      sourceFile,
    });
  }

  return { detectedVariety, rows };
}
