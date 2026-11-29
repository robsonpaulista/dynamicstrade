import { NextRequest, NextResponse } from "next/server";
import { captureDailyCepeaMilho } from "@/lib/cepea-history";

export const dynamic = "force-dynamic";

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // Em produção, CRON_SECRET é obrigatório. Em dev local, permite teste direto.
    return process.env.NODE_ENV !== "production";
  }
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${secret}`;
}

async function handleCapture(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { ok: false, message: "Não autorizado." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const result = await captureDailyCepeaMilho();
    return NextResponse.json(result, {
      status: result.ok ? 200 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : "erro desconhecido";
    console.error("[cron/cepea-milho] falha na captura diária:", detail);
    return NextResponse.json(
      {
        ok: false,
        message: "Falha ao gravar captura diária do CEPEA Milho.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return handleCapture(request);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return handleCapture(request);
}
