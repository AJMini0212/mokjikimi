"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_FILTER, isFilterId, type FilterId, type FilterMode } from "@/lib/filters";

// ----------------------------------------------------
// 내가 고른 필터와 표시 방식 (브라우저에 저장해 다음 입장 때도 유지)
// ----------------------------------------------------
const FILTER_KEY = "mokjikimi:filter";
const MODE_KEY = "mokjikimi:filter-mode";
const listeners = new Set<() => void>();
const memory: Record<string, string> = {};

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory[key] ?? null;
  } catch {
    return memory[key] ?? null;
  }
}

function write(key: string, value: string) {
  memory[key] = value;
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장소 접근이 막힌 환경에서는 메모리에만 보관
  }
  listeners.forEach((listener) => listener());
}

export function useFilterSettings() {
  const rawFilter = useSyncExternalStore(subscribe, () => read(FILTER_KEY), () => null);
  const rawMode = useSyncExternalStore(subscribe, () => read(MODE_KEY), () => null);
  const filterId: FilterId = isFilterId(rawFilter) ? rawFilter : DEFAULT_FILTER;
  const filterMode: FilterMode = rawMode === "always" ? "always" : "slouch";

  const setFilterId = useCallback((id: FilterId) => write(FILTER_KEY, id), []);
  const setFilterMode = useCallback((mode: FilterMode) => write(MODE_KEY, mode), []);

  return { filterId, filterMode, setFilterId, setFilterMode };
}
