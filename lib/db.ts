import { Pool } from "pg";

/**
 * Pool de conexões Postgres (Supabase) usado apenas no servidor.
 * Nunca importe este módulo em componentes "use client".
 */
declare global {
  // eslint-disable-next-line no-var
  var __dynamicsTradePool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL não configurada no servidor.");
  }

  return new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 30_000,
    // Supabase usa certificado de cadeia própria. TODO: fixar o CA do Supabase para
    // remover rejectUnauthorized: false quando o ambiente de produção estiver definido.
    ssl: { rejectUnauthorized: false },
  });
}

export function getDb(): Pool {
  if (!globalThis.__dynamicsTradePool) {
    globalThis.__dynamicsTradePool = createPool();
  }
  return globalThis.__dynamicsTradePool;
}
