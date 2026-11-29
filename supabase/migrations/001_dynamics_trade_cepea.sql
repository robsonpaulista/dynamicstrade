-- Dynamics Trade: schema próprio, aditivo (não altera outros schemas do projeto).
-- Histórico auditável dos indicadores CEPEA/ESALQ.

create schema if not exists dynamics_trade;

create table if not exists dynamics_trade.cepea_indicator_daily (
  indicator_id   text        not null,          -- ex.: 'milho' (CEPEA id=77)
  price_date     date        not null,
  price_brl      numeric(12,4) not null check (price_brl > 0),  -- R$/saca 60 kg, à vista
  price_usd      numeric(12,4),                 -- US$/saca 60 kg, à vista (quando disponível)
  source         text        not null,          -- ex.: 'CEPEA/ESALQ - arquivo manual'
  source_file    text,                          -- nome do arquivo importado
  imported_at    timestamptz not null default now(),
  primary key (indicator_id, price_date)
);

create index if not exists cepea_indicator_daily_date_idx
  on dynamics_trade.cepea_indicator_daily (indicator_id, price_date desc);

-- Acesso apenas via servidor (service role / conexão direta). Sem políticas para anon/authenticated.
alter table dynamics_trade.cepea_indicator_daily enable row level security;
