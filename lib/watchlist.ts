export const DEFAULT_WATCHLIST: readonly string[] = [
  "PETR4",
  "VALE3",
  "ITUB4",
  "BBDC4",
  "BBAS3",
  "ABEV3",
  "WEGE3",
  "B3SA3",
  "RENT3",
  "SUZB3",
  "ELET3",
  "EQTL3",
  "PRIO3",
  "RADL3",
  "RAIL3",
  "JBSS3",
  "GGBR4",
  "CSNA3",
  "LREN3",
  "HAPV3",
  "ANTH34",
] as const;

export interface CommodityDefinition {
  symbol: string;
  displayCode: string;
  name: string;
  unit: string;
  exchange: string;
  currency: "USD" | "USc";
  /** Fator para converter o preço retornado pelo Yahoo em USD (ex.: 0.01 quando cotado em centavos). */
  toUsdFactor: number;
}

export const COMMODITIES_CATALOG: readonly CommodityDefinition[] = [
  {
    symbol: "BZ=F",
    displayCode: "BRENT",
    name: "Petróleo Brent",
    unit: "barril",
    exchange: "ICE",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "CL=F",
    displayCode: "WTI",
    name: "Petróleo WTI",
    unit: "barril",
    exchange: "NYMEX",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "ZS=F",
    displayCode: "SOJA",
    name: "Soja · Chicago",
    unit: "bushel",
    exchange: "CBOT",
    currency: "USD",
    toUsdFactor: 0.01,
  },
  {
    symbol: "ZC=F",
    displayCode: "MILHO",
    name: "Milho · Chicago",
    unit: "bushel",
    exchange: "CBOT",
    currency: "USD",
    toUsdFactor: 0.01,
  },
  {
    symbol: "ZW=F",
    displayCode: "TRIGO",
    name: "Trigo · Chicago",
    unit: "bushel",
    exchange: "CBOT",
    currency: "USD",
    toUsdFactor: 0.01,
  },
  {
    symbol: "GC=F",
    displayCode: "OURO",
    name: "Ouro · onça troy",
    unit: "oz troy",
    exchange: "COMEX",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "SI=F",
    displayCode: "PRATA",
    name: "Prata · onça troy",
    unit: "oz troy",
    exchange: "COMEX",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "KC=F",
    displayCode: "CAFE",
    name: "Café Arábica",
    unit: "libra-peso",
    exchange: "ICE",
    currency: "USc",
    toUsdFactor: 0.01,
  },
  {
    symbol: "SB=F",
    displayCode: "ACUCAR",
    name: "Açúcar Nº 11",
    unit: "libra-peso",
    exchange: "ICE",
    currency: "USc",
    toUsdFactor: 0.01,
  },
  {
    symbol: "HG=F",
    displayCode: "COBRE",
    name: "Cobre",
    unit: "libra-peso",
    exchange: "COMEX",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "CT=F",
    displayCode: "ALGODAO",
    name: "Algodão Nº 2",
    unit: "libra-peso",
    exchange: "ICE",
    currency: "USc",
    toUsdFactor: 0.01,
  },
  {
    symbol: "NG=F",
    displayCode: "GAS NAT",
    name: "Gás Natural",
    unit: "MMBtu",
    exchange: "NYMEX",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "CC=F",
    displayCode: "CACAU",
    name: "Cacau",
    unit: "tonelada",
    exchange: "ICE",
    currency: "USD",
    toUsdFactor: 1,
  },
  {
    symbol: "LE=F",
    displayCode: "BOI EUA",
    name: "Boi Gordo (EUA)",
    unit: "libra-peso",
    exchange: "CME",
    currency: "USc",
    toUsdFactor: 0.01,
  },
] as const;

export interface IndexDefinition {
  symbol: string;
  label: string;
  name: string;
  region: string;
}

export const INDICES_CATALOG: readonly IndexDefinition[] = [
  { symbol: "^BVSP", label: "IBOV", name: "Ibovespa", region: "Brasil" },
  { symbol: "^GSPC", label: "S&P 500", name: "S&P 500", region: "EUA" },
  { symbol: "^IXIC", label: "NASDAQ", name: "Nasdaq Composite", region: "EUA" },
  { symbol: "^DJI", label: "DOW JONES", name: "Dow Jones Industrial", region: "EUA" },
  { symbol: "BOVA11", label: "BOVA11", name: "ETF Ibovespa (B3)", region: "Brasil" },
  { symbol: "^VIX", label: "VIX", name: "Índice de Volatilidade", region: "EUA" },
] as const;

export const DEFAULT_INDEX_CHART_SYMBOL = "BOVA11";
export const DEFAULT_FX_CHART_SYMBOL = "BRL=X";
