"use client";

import { useEffect, useState, type RefObject } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Presentation,
  X,
} from "lucide-react";

export type DemoTargetKey = "header" | "radar" | "monitor" | "rightPanel";
export type DemoStepTarget = DemoTargetKey | "intro";

export interface DemoStep {
  id: string;
  target: DemoStepTarget;
  badge: string;
  title: string;
  description: string;
  highlights: readonly string[];
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DemoTourProps {
  isOpen: boolean;
  steps: readonly DemoStep[];
  currentStepIndex: number;
  targets: Record<DemoTargetKey, RefObject<HTMLDivElement | null>>;
  onStepChange: (index: number) => void;
  onClose: () => void;
}

const AUTO_ADVANCE_SECONDS = 9;

export function DemoTour({
  isOpen,
  steps,
  currentStepIndex,
  targets,
  onStepChange,
  onClose,
}: DemoTourProps) {
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(AUTO_ADVANCE_SECONDS);

  const step = steps[currentStepIndex] ?? null;
  const total = steps.length;
  const isLast = currentStepIndex >= total - 1;

  // Mede a posição do elemento alvo via React ref (sem manipulação direta do DOM)
  useEffect(() => {
    if (!isOpen || !step || step.target === "intro") {
      setRect(null);
      return;
    }

    const targetKey = step.target;
    const measure = (): void => {
      const el = targets[targetKey]?.current;
      if (!el) {
        setRect(null);
        return;
      }
      const box = el.getBoundingClientRect();
      setRect({
        top: Math.max(4, box.top - 4),
        left: Math.max(4, box.left - 4),
        width: box.width + 8,
        height: box.height + 8,
      });
    };

    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    const rafId = window.requestAnimationFrame(measure);

    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, step, targets]);

  // Atalhos de teclado: Setas para navegar, Esc para fechar
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowRight") {
        if (currentStepIndex < total - 1) {
          onStepChange(currentStepIndex + 1);
        } else {
          onClose();
        }
      } else if (event.key === "ArrowLeft" && currentStepIndex > 0) {
        onStepChange(currentStepIndex - 1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, currentStepIndex, total, onStepChange, onClose]);

  // Modo apresentação automática: decrementa contador a cada 1s
  useEffect(() => {
    if (!isOpen || !autoPlay) {
      setCountdown(AUTO_ADVANCE_SECONDS);
      return;
    }

    setCountdown(AUTO_ADVANCE_SECONDS);
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isOpen, autoPlay, currentStepIndex]);

  // Quando o contador chega a 0, avança o passo fora do state updater
  useEffect(() => {
    if (!isOpen || !autoPlay || countdown > 0) return;

    if (currentStepIndex < total - 1) {
      onStepChange(currentStepIndex + 1);
    } else {
      setAutoPlay(false);
    }
  }, [isOpen, autoPlay, countdown, currentStepIndex, total, onStepChange]);

  // Reseta autoPlay ao fechar
  useEffect(() => {
    if (!isOpen) {
      setAutoPlay(false);
    }
  }, [isOpen]);

  if (!isOpen || !step) return null;

  const isIntro = step.target === "intro";

  // Posiciona o card de explicação sem cobrir a área destacada
  const cardPositionClass =
    step.target === "header" || step.target === "radar" || step.target === "monitor"
      ? "fixed bottom-4 right-4 w-[calc(100vw-2rem)] max-w-[420px]"
      : "fixed bottom-4 left-4 w-[calc(100vw-2rem)] max-w-[420px]";

  const progressPct = Math.round(((currentStepIndex + 1) / total) * 100);

  const cardBody = (
    <div
      style={{ maxWidth: isIntro ? "640px" : "420px" }}
      className={`${
        isIntro ? "w-full" : cardPositionClass
      } pointer-events-auto rounded-md border border-amber-500/50 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/80 overflow-hidden`}
    >
      {/* Barra de progresso */}
      <div className="h-1 bg-zinc-800 w-full">
        <div
          className="h-full bg-amber-400 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Cabeçalho do card */}
      <div
        style={{ padding: isIntro ? "12px 24px" : "10px 18px" }}
        className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/70"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Presentation className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 truncate">
            Demo · {step.badge}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10.5px] font-mono text-zinc-400">
            {currentStepIndex + 1} / {total}
          </span>
          <button
            type="button"
            onClick={onClose}
            title="Encerrar apresentação (Esc)"
            className="p-0.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Conteúdo */}
      <div
        style={{ padding: isIntro ? "20px 24px" : "14px 18px" }}
        className={isIntro ? "space-y-3.5" : "space-y-2"}
      >
        <h3
          className={`${
            isIntro ? "text-base" : "text-sm"
          } font-bold text-zinc-100 leading-snug`}
        >
          {step.title}
        </h3>
        <p className="text-xs text-zinc-300 leading-relaxed">
          {step.description}
        </p>
        {step.highlights.length > 0 && (
          <ul className="space-y-1.5 pt-0.5">
            {step.highlights.map((item) => (
              <li
                key={item}
                className="text-[11px] text-zinc-400 flex items-start gap-2 leading-relaxed"
              >
                <span className="text-amber-400 font-bold leading-4">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Controles de navegação */}
      <div
        style={{ padding: isIntro ? "12px 24px" : "10px 18px" }}
        className="flex items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-900/50"
      >
        <button
          type="button"
          onClick={() => setAutoPlay((prev) => !prev)}
          title={
            autoPlay
              ? "Pausar avanço automático"
              : "Avançar passos automaticamente"
          }
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-xs border text-[11px] font-medium cursor-pointer transition-colors ${
            autoPlay
              ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
              : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white"
          }`}
        >
          {autoPlay ? (
            <>
              <Pause className="h-3 w-3" />
              <span className="font-mono">{countdown}s</span>
            </>
          ) : (
            <>
              <Play className="h-3 w-3" />
              <span>Auto</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentStepIndex === 0}
            onClick={() => onStepChange(currentStepIndex - 1)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xs border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium cursor-pointer transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Anterior
          </button>
          <button
            type="button"
            onClick={() =>
              isLast ? onClose() : onStepChange(currentStepIndex + 1)
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-[11px] cursor-pointer transition-colors"
          >
            {isLast ? "Concluir" : "Próximo"}
            {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none"
      role="dialog"
      aria-modal={isIntro}
      aria-label="Apresentação guiada do Dynamics Trade"
    >
      {isIntro ? (
        <div className="fixed inset-0 flex items-center justify-center p-4 bg-zinc-950/75 backdrop-blur-md pointer-events-auto">
          {cardBody}
        </div>
      ) : (
        <>
          {rect && (
            <div
              className="fixed rounded-sm border-2 border-amber-400 shadow-[0_0_0_9999px_rgba(9,9,11,0.58)] transition-all duration-300 ease-out pointer-events-none"
              style={{
                top: `${rect.top}px`,
                left: `${rect.left}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
              }}
            />
          )}
          {cardBody}
        </>
      )}
    </div>
  );
}
