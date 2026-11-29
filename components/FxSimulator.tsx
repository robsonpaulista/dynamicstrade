"use client";

import { useEffect, useState } from "react";
import { Calculator, RotateCcw } from "lucide-react";
import { formatBRL, formatFx } from "@/lib/format";

interface FxSimulatorProps {
  /** Cotação comercial do dólar. `null` quando indisponível: o simulador não calcula sem referência real. */
  referenceUsdBrl: number | null;
}

export function FxSimulator({ referenceUsdBrl }: FxSimulatorProps) {
  const reference = referenceUsdBrl ?? 0;
  const [usdAmount, setUsdAmount] = useState<number>(100_000);
  const [scenarioRate, setScenarioRate] = useState<number>(reference);
  const [hasCustomRate, setHasCustomRate] = useState<boolean>(false);

  useEffect(() => {
    if (!hasCustomRate && reference > 0) {
      setScenarioRate(reference);
    }
  }, [reference, hasCustomRate]);

  const hasReference = reference > 0;

  if (!hasReference) {
    return (
      <section className="flex flex-col items-center justify-center gap-2 border border-zinc-800 bg-zinc-950 rounded-sm h-full p-6 text-center">
        <Calculator className="h-5 w-5 text-zinc-500" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
          Simulador Cambial indisponível
        </h3>
        <p className="text-[11px] text-zinc-500 max-w-xs">
          Aguardando uma cotação real do dólar comercial. O simulador não usa
          valores estimados como referência.
        </p>
      </section>
    );
  }

  const referenceCost = usdAmount * reference;
  const estimatedCost = usdAmount * scenarioRate;
  const impact = estimatedCost - referenceCost;
  const impactPercent =
    referenceCost > 0 ? (impact / referenceCost) * 100 : 0;

  const handleRestore = (): void => {
    setScenarioRate(reference);
    setHasCustomRate(false);
  };

  return (
    <section className="flex flex-col border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden h-full">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800 bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <Calculator className="h-3.5 w-3.5 text-amber-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
            Simulador de Exposição Cambial
          </h3>
        </div>
        <span className="text-[11px] font-mono text-zinc-400">
          Ref.: US$ 1 = R$ {formatFx(reference)}
        </span>
      </div>

      <div className="p-4 flex flex-col gap-4 flex-1 overflow-auto">
        <div>
          <label
            htmlFor="usd-operation-input"
            className="block text-xs text-zinc-400 mb-1.5"
          >
            Valor da operação em dólares (US$)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="usd-operation-input"
              type="number"
              min={0}
              step={1000}
              value={usdAmount}
              onChange={(e) =>
                setUsdAmount(Math.max(0, Number(e.target.value) || 0))
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-sm px-3 py-2 font-mono text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {[25_000, 50_000, 100_000, 250_000, 500_000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setUsdAmount(preset)}
                className={`px-2 py-0.5 rounded-xs font-mono text-[11px] border transition-colors cursor-pointer ${
                  usdAmount === preset
                    ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                US$ {(preset / 1000).toFixed(0)}k
              </button>
            ))}
          </div>
        </div>

        <div className="border border-zinc-800/80 bg-zinc-900/40 rounded-sm p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-zinc-400">Cenário de câmbio</span>
            <span className="font-mono text-lg font-bold text-amber-400 tabular-nums">
              R$ {formatFx(scenarioRate)}
            </span>
          </div>

          <input
            type="range"
            min={Math.max(0.5, reference * 0.8)}
            max={reference * 1.25}
            step={0.01}
            value={Math.min(reference * 1.25, Math.max(reference * 0.8, scenarioRate))}
            onChange={(e) => {
              setScenarioRate(Number(e.target.value));
              setHasCustomRate(true);
            }}
            aria-label="Cenário de câmbio USD/BRL"
            className="w-full accent-amber-500 cursor-pointer"
          />

          <div className="flex justify-between font-mono text-[10px] text-zinc-500 mt-1">
            <span>R$ {formatFx(reference * 0.8)}</span>
            <span>Ref. R$ {formatFx(reference)}</span>
            <span>R$ {formatFx(reference * 1.25)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <div className="p-3 rounded-sm border border-zinc-800 bg-zinc-900/60">
            <span className="text-[11px] text-zinc-400 block">
              Custo estimado da operação
            </span>
            <span className="font-mono text-2xl font-bold text-zinc-100 tabular-nums">
              {formatBRL(estimatedCost)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-sm border border-zinc-800 bg-zinc-900/40">
              <span className="text-[11px] text-zinc-400 block">
                Custo na referência
              </span>
              <span className="font-mono text-sm font-semibold text-zinc-200 tabular-nums">
                {formatBRL(referenceCost)}
              </span>
            </div>

            <div className="p-3 rounded-sm border border-zinc-800 bg-zinc-900/40">
              <span className="text-[11px] text-zinc-400 block">
                Impacto no custo
              </span>
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  impact === 0
                    ? "text-zinc-300"
                    : impact < 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                }`}
              >
                {impact > 0 ? "+" : ""}
                {formatBRL(impact)}{" "}
                <span className="text-[11px] font-normal">
                  ({impactPercent > 0 ? "+" : ""}
                  {impactPercent.toFixed(2).replace(".", ",")}%)
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80 mt-auto">
          <button
            type="button"
            onClick={handleRestore}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs border border-zinc-700 bg-zinc-900 text-xs text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar câmbio de referência
          </button>
        </div>

        <p className="text-[10.5px] text-zinc-500 leading-relaxed">
          Simulação baseada na cotação comercial de referência. Não inclui IOF,
          impostos, frete, spread bancário ou despesas aduaneiras.
        </p>
      </div>
    </section>
  );
}
