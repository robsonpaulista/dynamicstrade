"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CalendarResponse,
  MacroResponse,
  NewsResponse,
} from "@/lib/types";
import {
  getEconomicCalendar,
  getMacroIndicators,
  getMarketNews,
} from "@/services/marketService";

const NEWS_POLL_INTERVAL_MS = 10 * 60 * 1000; // 10 min
const MACRO_POLL_INTERVAL_MS = 60 * 60 * 1000; // 60 min

export interface UseEconomicIntelligenceResult {
  macro: MacroResponse | null;
  calendar: CalendarResponse | null;
  news: NewsResponse | null;
  isLoading: boolean;
}

export function useEconomicIntelligence(): UseEconomicIntelligenceResult {
  const [macro, setMacro] = useState<MacroResponse | null>(null);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadMacroAndCalendar = useCallback(async (): Promise<void> => {
    const [macroRes, calRes] = await Promise.allSettled([
      getMacroIndicators(),
      getEconomicCalendar(),
    ]);
    if (!isMountedRef.current) return;
    if (macroRes.status === "fulfilled") {
      setMacro(macroRes.value);
    }
    if (calRes.status === "fulfilled") {
      setCalendar(calRes.value);
    }
  }, []);

  const loadNews = useCallback(async (): Promise<void> => {
    try {
      const newsRes = await getMarketNews();
      if (!isMountedRef.current) return;
      setNews(newsRes);
    } catch {
      // Mantém último estado válido
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadMacroAndCalendar(), loadNews()]).finally(() => {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    });
  }, [loadMacroAndCalendar, loadNews]);

  useEffect(() => {
    const newsTimer = window.setInterval(() => {
      if (document.hidden) return;
      void loadNews();
    }, NEWS_POLL_INTERVAL_MS);

    const macroTimer = window.setInterval(() => {
      if (document.hidden) return;
      void loadMacroAndCalendar();
    }, MACRO_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(newsTimer);
      window.clearInterval(macroTimer);
    };
  }, [loadMacroAndCalendar, loadNews]);

  return { macro, calendar, news, isLoading };
}
