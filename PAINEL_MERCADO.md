# Painel de Mercado em Tempo Real (Dólar + B3)

## Objetivo
Painel web denso, estilo terminal, com acompanhamento quase em tempo real de:
- Dólar (USD/BRL)
- Ibovespa e principais índices
- Principais ações da B3 (watchlist)

Stack: Next.js (App Router) + TypeScript + Tailwind CSS (+ Supabase opcional).

## Layout
1. **Faixa fixa no topo (ticker):** USD/BRL, Ibovespa, S&P 500, EUR/BRL, com variação do dia.
2. **Coluna esquerda (60%):** tabela de ações, densa, linhas compactas.
   - Colunas: Ticker | Preço | Var. Dia | Var. Semana | Var. Mês | Var. Ano | Volume
   - Verde para alta, vermelho para queda. Fonte monoespaçada.
   - Ordenação por qualquer coluna; filtro por busca.
3. **Coluna direita (40%):** gráfico de candles do ativo selecionado (clique na linha) + gráfico do índice (ex.: Ibovespa ou ETF BOVA11).
4. Tema escuro, alto contraste, sem espaçamentos grandes.

## Fontes de dados
| Dado | Fonte | Observação |
|---|---|---|
| Dólar/Euro | AwesomeAPI (`economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL`) | Gratuita, quase tempo real |
| Dólar oficial | PTAX Banco Central (API Olinda) | Só fechamento diário |
| Ações B3 / Ibovespa | brapi.dev (`/api/quote/PETR4,VALE3?token=...`) | Gratuito com atraso (~15 min); planos pagos atualizam mais rápido |
| Histórico/candles | brapi.dev (`range` e `interval`) ou Yahoo Finance | Para gráficos |
| Gráficos prontos (alternativa) | Widgets TradingView | Embed gratuito, B3 com atraso |

Observação: tempo real verdadeiro na B3 exige licença paga (ex.: Cedro, Nelogica). Com fontes gratuitas, assumir atraso de ~15 min e exibir "atualizado há X s" no painel.

## Arquitetura
- **Nunca chamar as APIs direto do navegador.** Todas as chamadas passam por rotas do Next.js, com cache curto, para proteger o token e não estourar limites.
- `GET /api/quotes?symbols=PETR4,VALE3,...` → cotações da watchlist (cache 10–15 s).
- `GET /api/fx` → dólar e euro (cache 10 s).
- `GET /api/history?symbol=PETR4&range=3mo&interval=1d` → candles (cache 5 min).
- No cliente: polling com SWR ou React Query (`refetchInterval` 10–15 s), pausando quando a aba está oculta e fora do pregão (B3: 10h–17h55, seg–sex, horário de Brasília).
- Variáveis de ambiente: `BRAPI_TOKEN` (somente servidor).

## Estrutura sugerida
```
app/
  page.tsx                 # layout do painel
  api/quotes/route.ts
  api/fx/route.ts
  api/history/route.ts
components/
  TickerBar.tsx            # faixa superior
  WatchlistTable.tsx       # tabela de ações
  CandleChart.tsx          # gráfico (lightweight-charts)
  StatusBadge.tsx          # "atualizado há Xs" / mercado aberto/fechado
lib/
  brapi.ts                 # cliente brapi
  fx.ts                    # cliente AwesomeAPI
  watchlist.ts             # lista de tickers
  format.ts                # formatação BRL, %, cores
```

## Watchlist inicial (editável)
PETR4, VALE3, ITUB4, BBDC4, BBAS3, ABEV3, WEGE3, B3SA3, RENT3, SUZB3, ELET3, EQTL3, PRIO3, RADL3, RAIL3, JBSS3, GGBR4, CSNA3, LREN3, HAPV3

Índices: IBOV (^BVSP), BOVA11. Câmbio: USD-BRL, EUR-BRL.

## Ordem de implementação
1. Projeto Next.js + Tailwind, tema escuro, layout estático com dados mock.
2. Rotas `/api/fx` e `/api/quotes` com cache; validar respostas.
3. `TickerBar` e `WatchlistTable` ligados às rotas, com polling.
4. Cores de alta/queda, ordenação, busca, indicador de mercado aberto/fechado.
5. `/api/history` + `CandleChart` (biblioteca `lightweight-charts`), seleção por clique na linha.
6. Persistência da watchlist por usuário no Supabase (opcional).
7. Tratamento de erros (API fora do ar mostra último valor + aviso), testes básicos, deploy (Vercel).

## Critérios de pronto
- Dólar e ações atualizam sozinhos sem recarregar a página.
- Nenhum token exposto no navegador.
- Exibe horário da última atualização e se o mercado está aberto.
- Funciona bem em tela grande (TV/monitor) e é legível no celular.
