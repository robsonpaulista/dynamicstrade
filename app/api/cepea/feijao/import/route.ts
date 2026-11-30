import { NextResponse } from "next/server";
import { clearCache } from "@/lib/cache";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

interface FeijaoImportEntry {
  indicatorId: string;
  priceDate: string;
  priceBrl: number;
  sourceFile?: string;
}

interface FeijaoImportPayload {
  entries: FeijaoImportEntry[];
}

const VALID_INDICATOR_RE =
  /^feijao-(carioca-p12|carioca-n8|preto-t1):[a-z0-9-]+$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCE_LABEL = "CEPEA/CNA (print app)";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as Partial<FeijaoImportPayload>;
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];

    if (rawEntries.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Nenhuma cotação enviada para gravação." },
        { status: 400 }
      );
    }

    if (rawEntries.length > 200) {
      return NextResponse.json(
        { ok: false, error: "Limite de 200 cotações por envio." },
        { status: 400 }
      );
    }

    const validEntries: FeijaoImportEntry[] = [];
    for (const item of rawEntries) {
      const indicatorId = String(item?.indicatorId ?? "").trim().toLowerCase();
      const priceDate = String(item?.priceDate ?? "").trim();
      const priceBrl = Number(item?.priceBrl);
      const sourceFile = item?.sourceFile
        ? String(item.sourceFile).slice(0, 120)
        : "print-app";

      if (!VALID_INDICATOR_RE.test(indicatorId)) {
        return NextResponse.json(
          { ok: false, error: `Indicador inválido: ${indicatorId}` },
          { status: 400 }
        );
      }
      if (!VALID_DATE_RE.test(priceDate)) {
        return NextResponse.json(
          { ok: false, error: `Data inválida: ${priceDate}` },
          { status: 400 }
        );
      }
      if (!Number.isFinite(priceBrl) || priceBrl <= 0 || priceBrl > 10000) {
        return NextResponse.json(
          { ok: false, error: `Valor inválido para ${indicatorId}: ${priceBrl}` },
          { status: 400 }
        );
      }

      validEntries.push({ indicatorId, priceDate, priceBrl, sourceFile });
    }

    const pool = getDb();
    const client = await pool.connect();
    try {
      await client.query("begin");
      for (const entry of validEntries) {
        await client.query(
          `insert into dynamics_trade.cepea_indicator_daily
             (indicator_id, price_date, price_brl, price_usd, source, source_file)
           values ($1, $2, $3, null, $4, $5)
           on conflict (indicator_id, price_date) do update set
             price_brl   = excluded.price_brl,
             source      = excluded.source,
             source_file = excluded.source_file,
             imported_at = now()`,
          [
            entry.indicatorId,
            entry.priceDate,
            entry.priceBrl,
            SOURCE_LABEL,
            entry.sourceFile ?? "print-app",
          ]
        );
      }
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }

    // Invalida o cache de 6h do CEPEA para refletir imediatamente no painel
    clearCache("cepea-db:");

    const uniqueDates = [...new Set(validEntries.map((e) => e.priceDate))].sort();

    return NextResponse.json(
      {
        ok: true,
        saved: validEntries.length,
        dates: uniqueDates,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao salvar dados.";
    console.error("[cepea/feijao/import] erro:", message);
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
