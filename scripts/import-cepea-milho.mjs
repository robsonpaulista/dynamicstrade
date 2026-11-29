#!/usr/bin/env node
/**
 * Importa o histórico CEPEA/ESALQ do Milho (arquivo .xls/.xlsx baixado manualmente
 * do site da CEPEA) para o schema dynamics_trade do Supabase.
 *
 * Uso:
 *   node --env-file=.env.local scripts/import-cepea-milho.mjs CEPEA_20261129201606.xls
 *   node scripts/import-cepea-milho.mjs CEPEA_20261129201606.xls --dry-run   (somente valida o arquivo)
 *
 * Idempotente: aplica a migração com "if not exists" e faz upsert por (indicator_id, price_date).
 */
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import pg from "pg";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const ROOT = resolve(__dirname, "..");
const MIGRATION_FILE = resolve(ROOT, "supabase/migrations/001_dynamics_trade_cepea.sql");
const INDICATOR_ID = "milho";
const SOURCE = "CEPEA/ESALQ (arquivo manual)";
const BATCH_SIZE = 500;
const DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

function parseArgs(argv) {
  const dryRun = argv.includes("--dry-run");
  const filePath = argv.find((a) => !a.startsWith("--"));
  if (!filePath) {
    throw new Error("Informe o caminho do arquivo CEPEA (.xls ou .xlsx).");
  }
  return { filePath: resolve(process.cwd(), filePath), dryRun };
}

/**
 * Lê a planilha do CEPEA: cabeçalho "Data | À vista R$ | À vista US$" e linhas dd/mm/aaaa.
 * Retorna registros normalizados e um relatório de descartes.
 */
export function parseCepeaWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = wb.SheetNames.find((name) => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null, raw: true });
    return rows.some((r) => r[0] === "Data");
  });
  if (!sheetName) {
    throw new Error("Cabeçalho 'Data' não encontrado em nenhuma aba do arquivo.");
  }

  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });
  const headerIdx = rows.findIndex((r) => r[0] === "Data");
  const records = new Map();
  const discarded = { invalidDate: 0, invalidPrice: 0, duplicate: 0 };

  for (const row of rows.slice(headerIdx + 1)) {
    if (row.every((v) => v === null || v === "")) continue;
    const raw = typeof row[0] === "string" ? row[0].trim() : "";
    const m = raw.match(DATE_RE);
    if (!m) {
      discarded.invalidDate += 1;
      continue;
    }
    const priceBrl = row[1];
    if (typeof priceBrl !== "number" || !Number.isFinite(priceBrl) || priceBrl <= 0) {
      discarded.invalidPrice += 1;
      continue;
    }
    const priceUsd = typeof row[2] === "number" && Number.isFinite(row[2]) ? row[2] : null;
    const time = `${m[3]}-${m[2]}-${m[1]}`;
    if (records.has(time)) {
      discarded.duplicate += 1;
    }
    records.set(time, { time, priceBrl, priceUsd });
  }

  const items = [...records.values()].sort((a, b) => a.time.localeCompare(b.time));
  return { sheetName, items, discarded };
}

function summarize(items) {
  if (items.length === 0) return "nenhum registro válido";
  const first = items[0];
  const last = items[items.length - 1];
  const minItem = items.reduce((a, b) => (b.priceBrl < a.priceBrl ? b : a));
  const maxItem = items.reduce((a, b) => (b.priceBrl > a.priceBrl ? b : a));
  return [
    `${items.length} registros`,
    `${first.time} → ${last.time}`,
    `mín. R$ ${minItem.priceBrl} (${minItem.time})`,
    `máx. R$ ${maxItem.priceBrl} (${maxItem.time})`,
  ].join(" · ");
}

async function upsertItems(client, items, fileName) {
  const importedAt = new Date().toISOString();
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const chunk = items.slice(i, i + BATCH_SIZE);
    const values = [];
    const params = [];
    chunk.forEach((it, j) => {
      const p = j * 7;
      values.push(
        `($${p + 1},$${p + 2},$${p + 3},$${p + 4},$${p + 5},$${p + 6},$${p + 7})`
      );
      params.push(INDICATOR_ID, it.time, it.priceBrl, it.priceUsd, SOURCE, fileName, importedAt);
    });
    await client.query(
      `insert into dynamics_trade.cepea_indicator_daily
         (indicator_id, price_date, price_brl, price_usd, source, source_file, imported_at)
       values ${values.join(",")}
       on conflict (indicator_id, price_date) do update set
         price_brl = excluded.price_brl,
         price_usd = excluded.price_usd,
         source = excluded.source,
         source_file = excluded.source_file,
         imported_at = excluded.imported_at`,
      params
    );
  }
}

async function main() {
  const { filePath, dryRun } = parseArgs(process.argv.slice(2));
  const fileName = basename(filePath);
  const { sheetName, items, discarded } = parseCepeaWorkbook(readFileSync(filePath));

  console.log(`Arquivo: ${fileName} (aba "${sheetName}")`);
  console.log(`Resumo: ${summarize(items)}`);
  console.log(
    `Descartados: data inválida=${discarded.invalidDate}, preço inválido=${discarded.invalidPrice}, duplicados=${discarded.duplicate}`
  );

  if (dryRun) {
    console.log("Modo --dry-run: nada foi gravado.");
    return;
  }

  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DIRECT_URL/DATABASE_URL ausente. Use: node --env-file=.env.local ...");
  }

  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query("begin");
    await client.query(readFileSync(MIGRATION_FILE, "utf8"));
    await upsertItems(client, items, fileName);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }

  // Verificação pós-importação
  const check = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await check.connect();
  try {
    const { rows } = await check.query(
      `select count(*)::int as n, to_char(min(price_date),'YYYY-MM-DD') as first,
              to_char(max(price_date),'YYYY-MM-DD') as last
         from dynamics_trade.cepea_indicator_daily where indicator_id = $1`,
      [INDICATOR_ID]
    );
    console.log(`Banco (milho): ${rows[0].n} registros · ${rows[0].first} → ${rows[0].last}`);
    if (rows[0].n < items.length) {
      throw new Error("Contagem no banco menor que os registros importados.");
    }
  } finally {
    await check.end();
  }
  console.log("Importação concluída.");
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error("Falha na importação:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
