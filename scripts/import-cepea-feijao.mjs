#!/usr/bin/env node
/**
 * Importa planilhas CEPEA/CNA de Feijão (multi-região em colunas)
 * para dynamics_trade.cepea_indicator_daily no Supabase.
 *
 * Detecta automaticamente o tipo pelo título da linha 0:
 *  - "peneira 12" / "notas 9"  -> feijao-carioca-p12:<regiao>
 *  - "notas 8"                 -> feijao-carioca-n8:<regiao>
 *  - "feijão-preto" / "preto"  -> feijao-preto-t1:<regiao>
 *
 * Uso:
 *   npm run cepea:import-feijao -- CEPEA_20261130123908.xls
 *   npm run cepea:import-feijao -- CEPEA_20261130123908.xls --dry-run
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import XLSX from "xlsx";

const { Pool } = pg;
const SOURCE = "CEPEA/CNA (arquivo manual)";

function slugifyRegion(colHeader) {
  const clean = String(colHeader)
    .replace(/\s*Valor\s*R\$\/sc\s*$/i, "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean;
}

function detectVarietyPrefix(title) {
  const norm = String(title ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (norm.includes("peneira 12") || norm.includes("notas 9")) {
    return "feijao-carioca-p12";
  }
  if (norm.includes("notas 8")) {
    return "feijao-carioca-n8";
  }
  if (norm.includes("preto")) {
    return "feijao-preto-t1";
  }
  throw new Error(`Tipo de feijão não reconhecido no título: "${title}"`);
}

function parseBrDateToIso(raw) {
  const match = String(raw ?? "").trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const d = Number(dd);
  const m = Number(mm);
  const y = Number(yyyy);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${yyyy}-${mm}-${dd}`;
}

function parsePrice(raw) {
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const normalized = str.includes(",")
    ? str.replace(/\./g, "").replace(",", ".")
    : str;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseCepeaFeijaoWorkbook(buffer) {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false });

  const title = rows[0]?.[0] ?? "";
  const prefix = detectVarietyPrefix(title);

  const headerIdx = rows.findIndex(
    (r) => String(r?.[0] ?? "").trim().toLowerCase() === "data"
  );
  if (headerIdx < 0) {
    throw new Error("Cabeçalho 'Data' não encontrado na planilha.");
  }

  const headerRow = rows[headerIdx];
  const regionCols = [];
  for (let col = 1; col < headerRow.length; col += 1) {
    const label = String(headerRow[col] ?? "").trim();
    if (!label) continue;
    const slug = slugifyRegion(label);
    if (!slug) continue;
    regionCols.push({ col, label, indicatorId: `${prefix}:${slug}` });
  }

  const dedup = new Map();
  let invalidDates = 0;

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const priceDate = parseBrDateToIso(row[0]);
    if (!priceDate) {
      invalidDates += 1;
      continue;
    }

    for (const rc of regionCols) {
      const priceBrl = parsePrice(row[rc.col]);
      if (priceBrl === null) continue;
      dedup.set(`${rc.indicatorId}|${priceDate}`, {
        indicatorId: rc.indicatorId,
        priceDate,
        priceBrl,
      });
    }
  }

  const records = [...dedup.values()];
  return { title, prefix, regionCols, records, invalidDates };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const fileArg = args.find((a) => !a.startsWith("--"));
  if (!fileArg) {
    console.error("Uso: npm run cepea:import-feijao -- <arquivo.xls> [--dry-run]");
    process.exit(1);
  }

  const absPath = path.resolve(process.cwd(), fileArg);
  const fileName = path.basename(absPath);
  const buffer = fs.readFileSync(absPath);
  const parsed = parseCepeaFeijaoWorkbook(buffer);

  const dates = parsed.records.map((r) => r.priceDate).sort();
  const uniqueSeries = new Set(parsed.records.map((r) => r.indicatorId));

  console.log(`Arquivo: ${fileName}`);
  console.log(`Título:  ${parsed.title}`);
  console.log(`Prefixo: ${parsed.prefix}`);
  console.log(`Séries com dados: ${uniqueSeries.size} (de ${parsed.regionCols.length} colunas)`);
  console.log(`Observações válidas: ${parsed.records.length}`);
  if (dates.length > 0) {
    console.log(`Período: ${dates[0]} até ${dates[dates.length - 1]}`);
  }

  if (dryRun) {
    console.log("--dry-run ativo: nada gravado.");
    return;
  }

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida em .env.local");

  const pool = new Pool({
    connectionString: url,
    max: 1,
    ssl: { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
    await client.query("begin");
    const batchSize = 500;
    for (let i = 0; i < parsed.records.length; i += batchSize) {
      const batch = parsed.records.slice(i, i + batchSize);
      const values = [];
      const placeholders = batch.map((rec, j) => {
        const p = j * 6;
        values.push(
          rec.indicatorId,
          rec.priceDate,
          rec.priceBrl,
          null,
          SOURCE,
          fileName
        );
        return `($${p + 1}, $${p + 2}, $${p + 3}, $${p + 4}, $${p + 5}, $${p + 6})`;
      });

      await client.query(
        `insert into dynamics_trade.cepea_indicator_daily
           (indicator_id, price_date, price_brl, price_usd, source, source_file)
         values ${placeholders.join(", ")}
         on conflict (indicator_id, price_date) do update set
           price_brl   = excluded.price_brl,
           source      = excluded.source,
           source_file = excluded.source_file,
           imported_at = now()`,
        values
      );
    }
    await client.query("commit");

    const check = await client.query(
      `select count(*)::int as total,
              count(distinct indicator_id)::int as series,
              to_char(min(price_date), 'YYYY-MM-DD') as first_date,
              to_char(max(price_date), 'YYYY-MM-DD') as last_date
         from dynamics_trade.cepea_indicator_daily
        where indicator_id like $1`,
      [`${parsed.prefix}:%`]
    );
    const stats = check.rows[0];
    console.log(
      `Conferência no banco (${parsed.prefix}:*): ${stats.total} linhas, ${stats.series} séries (${stats.first_date} a ${stats.last_date}).`
    );
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Erro na importação:", err);
  process.exit(1);
});
