"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  FEIJAO_KNOWN_REGIONS,
  FEIJAO_VARIETY_OPTIONS,
  parseCepeaFeijaoOcrText,
  type FeijaoVarietyPrefix,
  type ParsedFeijaoRow,
} from "@/lib/cepea-feijao-ocr";
import { importCepeaFeijaoEntries } from "@/services/marketService";

interface FeijaoPrintImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function FeijaoPrintImportModal({
  isOpen,
  onClose,
  onSaved,
}: FeijaoPrintImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rows, setRows] = useState<ParsedFeijaoRow[]>([]);
  const [isReading, setIsReading] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [processedFiles, setProcessedFiles] = useState<string[]>([]);

  const processFiles = useCallback(async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (imageFiles.length === 0) {
      setErrorMessage("Envie apenas arquivos de imagem (PNG, JPG ou WebP).");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsReading(true);

    try {
      const Tesseract = await import("tesseract.js");
      const extractedAll: ParsedFeijaoRow[] = [];
      const fileNames: string[] = [];

      for (let idx = 0; idx < imageFiles.length; idx += 1) {
        const file = imageFiles[idx]!;
        fileNames.push(file.name || `print-${idx + 1}.png`);
        setProgressText(
          `Lendo imagem ${idx + 1} de ${imageFiles.length}: ${file.name || "print"}...`
        );

        const result = await Tesseract.recognize(file, "por", {
          logger: (m) => {
            if (m.status === "recognizing text" && typeof m.progress === "number") {
              const pct = Math.round(m.progress * 100);
              setProgressText(
                `Lendo imagem ${idx + 1}/${imageFiles.length} (${pct}%)...`
              );
            }
          },
        });

        const parsed = parseCepeaFeijaoOcrText(
          result.data.text ?? "",
          file.name || `print-${idx + 1}`
        );
        extractedAll.push(...parsed.rows);
      }

      setProcessedFiles((prev) => [...prev, ...fileNames]);

      if (extractedAll.length === 0) {
        setErrorMessage(
          "Não foi possível identificar linhas de cotação na imagem. Você pode tentar um print mais nítido ou adicionar manualmente abaixo."
        );
      } else {
        setRows((prev) => {
          const map = new Map<string, ParsedFeijaoRow>();
          for (const r of prev) {
            map.set(`${r.variety}:${r.regionSlug}:${r.priceDate}`, r);
          }
          for (const r of extractedAll) {
            map.set(`${r.variety}:${r.regionSlug}:${r.priceDate}`, r);
          }
          return [...map.values()];
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Erro ao processar imagem.";
      setErrorMessage(`Falha na leitura OCR: ${msg}`);
    } finally {
      setIsReading(false);
      setProgressText("");
    }
  }, []);

  // Permite colar print diretamente com Ctrl+V / Cmd+V enquanto o modal estiver aberto
  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = (event: ClipboardEvent): void => {
      const items = event.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) pastedImages.push(file);
        }
      }
      if (pastedImages.length > 0) {
        event.preventDefault();
        void processFiles(pastedImages);
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isOpen, processFiles]);

  if (!isOpen) return null;

  const handleUpdateRow = (
    id: string,
    patch: Partial<ParsedFeijaoRow>
  ): void => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveRow = (id: string): void => {
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleAddEmptyRow = (): void => {
    const defaultDate = rows[0]?.priceDate ?? getTodayIso();
    const defaultVariety: FeijaoVarietyPrefix =
      rows[0]?.variety ?? "feijao-carioca-p12";
    setRows((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${prev.length}`,
        variety: defaultVariety,
        regionSlug: "sao-paulo",
        priceDate: defaultDate,
        priceBrl: 0,
        sourceFile: "manual-app",
      },
    ]);
  };

  const handleConfirmSave = async (): Promise<void> => {
    const invalid = rows.find(
      (r) =>
        !/^\d{4}-\d{2}-\d{2}$/.test(r.priceDate) ||
        !Number.isFinite(r.priceBrl) ||
        r.priceBrl <= 0
    );
    if (invalid) {
      setErrorMessage(
        "Há uma linha com data ou valor inválido. Corrija antes de salvar."
      );
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      const payload = rows.map((r) => ({
        indicatorId: `${r.variety}:${r.regionSlug}`,
        priceDate: r.priceDate,
        priceBrl: r.priceBrl,
        sourceFile: r.sourceFile,
      }));
      const res = await importCepeaFeijaoEntries(payload);
      setSuccessMessage(
        `${res.saved ?? payload.length} cotações gravadas com sucesso! Atualizando o painel...`
      );
      onSaved();
      window.setTimeout(() => {
        setRows([]);
        setProcessedFiles([]);
        setSuccessMessage(null);
        onClose();
      }, 900);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Erro ao salvar no banco.";
      setErrorMessage(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Importar print diário do Feijão CEPEA"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-zinc-950 border border-zinc-800 rounded-md shadow-2xl overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/60">
          <div>
            <h2 className="text-sm font-bold text-zinc-100 uppercase tracking-wider">
              Importar Print Diário · Feijão CEPEA/CNA
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Envie ou cole (Ctrl+V / Cmd+V) 1 ou os 3 prints da página do CEPEA.
              Os valores são lidos automaticamente para sua conferência antes de
              salvar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 rounded-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4">
          {/* Área de upload */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files.length > 0) {
                void processFiles(e.dataTransfer.files);
              }
            }}
            className="border border-dashed border-zinc-700 hover:border-amber-500/50 bg-zinc-900/40 rounded-sm p-4 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-sm bg-amber-500/10 border border-amber-500/30 text-amber-400">
                {isReading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Upload className="h-5 w-5" />
                )}
              </div>
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  {isReading
                    ? progressText || "Lendo imagem..."
                    : "Arraste os prints aqui, clique em Selecionar ou cole com Ctrl+V / Cmd+V"}
                </div>
                <div className="text-[11px] text-zinc-500">
                  Aceita PNG, JPG ou WebP · Pode enviar os 3 tipos de Feijão de
                  uma vez
                  {processedFiles.length > 0
                    ? ` · ${processedFiles.length} imagem(ns) lida(s)`
                    : ""}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void processFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
              <button
                type="button"
                disabled={isReading || isSaving}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xs bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Selecionar prints
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="px-3 py-2 rounded-xs border border-red-500/40 bg-red-500/10 text-red-300 text-xs">
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div className="px-3 py-2 rounded-xs border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {successMessage}
            </div>
          )}

          {/* Tabela de conferência */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                Dados extraídos para conferência ({rows.length} linha
                {rows.length === 1 ? "" : "s"})
              </span>
              <button
                type="button"
                onClick={handleAddEmptyRow}
                disabled={isSaving}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-xs border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-zinc-100 hover:border-zinc-600 text-[11px] cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Adicionar linha
              </button>
            </div>

            {rows.length === 0 ? (
              <div className="border border-zinc-800 rounded-xs p-6 text-center text-xs text-zinc-500">
                Nenhuma cotação carregada ainda. Envie ou cole um print da tabela
                do CEPEA acima.
              </div>
            ) : (
              <div className="border border-zinc-800 rounded-xs overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-900 text-[10.5px] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="text-left px-2.5 py-2">Tipo de Feijão</th>
                      <th className="text-left px-2.5 py-2">Praça / Região</th>
                      <th className="text-left px-2.5 py-2">Data</th>
                      <th className="text-right px-2.5 py-2">Valor (R$/sc)</th>
                      <th className="px-2 py-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {rows.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-900/40">
                        <td className="px-2 py-1.5">
                          <select
                            value={row.variety}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                variety: e.target.value as FeijaoVarietyPrefix,
                              })
                            }
                            className="bg-zinc-900 border border-zinc-700 rounded-xs px-2 py-1 text-[11.5px] text-zinc-200 w-full"
                          >
                            {FEIJAO_VARIETY_OPTIONS.map((opt) => (
                              <option key={opt.prefix} value={opt.prefix}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={row.regionSlug}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                regionSlug: e.target.value,
                              })
                            }
                            className="bg-zinc-900 border border-zinc-700 rounded-xs px-2 py-1 text-[11.5px] text-zinc-200 w-full"
                          >
                            {FEIJAO_KNOWN_REGIONS.map((reg) => (
                              <option key={reg.slug} value={reg.slug}>
                                {reg.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="date"
                            value={row.priceDate}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                priceDate: e.target.value,
                              })
                            }
                            className="bg-zinc-900 border border-zinc-700 rounded-xs px-2 py-1 text-[11.5px] font-mono text-zinc-200"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={row.priceBrl}
                            onChange={(e) =>
                              handleUpdateRow(row.id, {
                                priceBrl: Number(e.target.value),
                              })
                            }
                            className="bg-zinc-900 border border-zinc-700 rounded-xs px-2 py-1 text-[11.5px] font-mono text-right text-zinc-100 w-24"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                            aria-label="Remover linha"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Rodapé de confirmação */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-zinc-800 bg-zinc-900/60">
          <span className="text-[11.5px] text-zinc-300">
            {rows.length > 0
              ? "Os dados conferem? Podemos salvar no banco e atualizar o painel?"
              : "Aguardando leitura dos prints."}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3 py-1.5 rounded-xs border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-zinc-100 text-xs cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={rows.length === 0 || isReading || isSaving}
              onClick={() => void handleConfirmSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xs bg-emerald-600 hover:bg-emerald-500 text-zinc-950 font-bold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Confirmar e Salvar no Painel"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
