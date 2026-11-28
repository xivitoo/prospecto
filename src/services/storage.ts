import { CACHE_TTL_MS } from '../constants.ts';
import type {
  CimaDocSeccion,
  CimaMedicamentoDetalle,
  HistoryItem,
  SavedCabinetItem,
  SearchFilter,
  ThemeMode,
} from '../types.ts';

const KEYS = {
  theme: 'prospecto_theme',
  fontSize: 'prospecto_font_size',
  initialFilter: 'prospecto_initial_filter',
  quickStarted: 'prospecto_quick_started',
  lastMed: 'prospecto_last_med',
  cabinet: 'prospecto_cabinet',
  history: 'prospecto_history',
  cachePrefix: 'prospecto_cache_v1_',
  offlineMedPrefix: 'prospecto_saved_med_',
};

interface CacheEnvelope<T> {
  cachedAt: number;
  data: T;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEYS.theme);
    if (saved === 'light' || saved === 'dark') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // ignore
  }
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

export function getStoredFontSize(): number {
  try {
    const raw = Number(localStorage.getItem(KEYS.fontSize));
    if (Number.isFinite(raw) && raw >= 14 && raw <= 24) return raw;
  } catch {
    // ignore
  }
  return 16;
}

export function saveFontSize(size: number): void {
  const clamped = Math.min(24, Math.max(14, size));
  try {
    localStorage.setItem(KEYS.fontSize, String(clamped));
  } catch {
    // ignore
  }
  document.documentElement.style.setProperty('--leaflet-font-size', `${clamped}px`);
  document.documentElement.style.setProperty('--text-scale', String(clamped / 16));
}

export function getQuickStarted(): boolean {
  try {
    return localStorage.getItem(KEYS.quickStarted) === '1';
  } catch {
    return false;
  }
}

export function setQuickStarted(filter: SearchFilter): void {
  try {
    localStorage.setItem(KEYS.quickStarted, '1');
    localStorage.setItem(KEYS.initialFilter, filter);
  } catch {
    // ignore
  }
}

export function getInitialFilter(): SearchFilter {
  try {
    const f = localStorage.getItem(KEYS.initialFilter);
    if (f === 'all' || f === 'otc' || f === 'rx' || f === 'generic') return f;
  } catch {
    // ignore
  }
  return 'all';
}

export function saveInitialFilter(filter: SearchFilter): void {
  try {
    localStorage.setItem(KEYS.initialFilter, filter);
  } catch {
    // ignore
  }
}

export function getLastMed(): string | null {
  try {
    return localStorage.getItem(KEYS.lastMed);
  } catch {
    return null;
  }
}

export function saveLastMed(nregistro: string | null): void {
  try {
    if (nregistro) {
      localStorage.setItem(KEYS.lastMed, nregistro);
    } else {
      localStorage.removeItem(KEYS.lastMed);
    }
  } catch {
    // ignore
  }
}

export function hasPriorUserSession(): boolean {
  return getQuickStarted() || Boolean(getLastMed()) || getCabinetItems().length > 0;
}

export function getCabinetItems(): SavedCabinetItem[] {
  try {
    const list = safeJsonParse<SavedCabinetItem[]>(localStorage.getItem(KEYS.cabinet), []);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function isInCabinet(nregistro: string): SavedCabinetItem | undefined {
  return getCabinetItems().find((item) => item.nregistro === nregistro);
}

export function saveToCabinet(
  detail: CimaMedicamentoDetalle,
  sections: CimaDocSeccion[],
  tag: string,
): SavedCabinetItem[] {
  const current = getCabinetItems().filter((item) => item.nregistro !== detail.nregistro);
  const newItem: SavedCabinetItem = {
    nregistro: detail.nregistro,
    nombre: detail.nombre,
    labtitular: detail.labtitular || detail.labcomercializador || '',
    pactivos: detail.pactivos || '',
    formaNombre: detail.formaFarmaceuticaSimplificada?.nombre || detail.formaFarmaceutica?.nombre || '',
    receta: Boolean(detail.receta),
    generico: Boolean(detail.generico),
    conduc: Boolean(detail.conduc),
    triangulo: Boolean(detail.triangulo),
    tag: tag.trim() || '🏠 Casa',
    savedAt: Date.now(),
  };
  const next = [newItem, ...current];
  try {
    localStorage.setItem(KEYS.cabinet, JSON.stringify(next));
    localStorage.setItem(
      `${KEYS.offlineMedPrefix}${detail.nregistro}`,
      JSON.stringify({ detail, sections, savedAt: Date.now() }),
    );
  } catch {
    // ignore quota errors gracefully
  }
  return next;
}

export function removeFromCabinet(nregistro: string): SavedCabinetItem[] {
  const next = getCabinetItems().filter((item) => item.nregistro !== nregistro);
  try {
    localStorage.setItem(KEYS.cabinet, JSON.stringify(next));
    localStorage.removeItem(`${KEYS.offlineMedPrefix}${nregistro}`);
  } catch {
    // ignore
  }
  return next;
}

export function getOfflineSavedMed(
  nregistro: string,
): { detail: CimaMedicamentoDetalle; sections: CimaDocSeccion[] } | null {
  try {
    const parsed = safeJsonParse<{ detail: CimaMedicamentoDetalle; sections: CimaDocSeccion[] } | null>(
      localStorage.getItem(`${KEYS.offlineMedPrefix}${nregistro}`),
      null,
    );
    return parsed?.detail ? parsed : null;
  } catch {
    return null;
  }
}

export function getHistoryItems(): HistoryItem[] {
  try {
    const list = safeJsonParse<HistoryItem[]>(localStorage.getItem(KEYS.history), []);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function recordHistory(detail: CimaMedicamentoDetalle): HistoryItem[] {
  const current = getHistoryItems().filter((item) => item.nregistro !== detail.nregistro);
  const item: HistoryItem = {
    nregistro: detail.nregistro,
    nombre: detail.nombre,
    pactivos: detail.pactivos || '',
    formaNombre: detail.formaFarmaceuticaSimplificada?.nombre || detail.formaFarmaceutica?.nombre || '',
    viewedAt: Date.now(),
  };
  const next = [item, ...current].slice(0, 12);
  try {
    localStorage.setItem(KEYS.history, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getCached<T>(key: string, allowExpired = false): { data: T; fresh: boolean } | null {
  try {
    const env = safeJsonParse<CacheEnvelope<T> | null>(
      localStorage.getItem(`${KEYS.cachePrefix}${key}`),
      null,
    );
    if (!env || typeof env.cachedAt !== 'number') return null;
    const age = Date.now() - env.cachedAt;
    const fresh = age <= CACHE_TTL_MS;
    if (!fresh && !allowExpired) return null;
    return { data: env.data, fresh };
  } catch {
    return null;
  }
}

export function setCached<T>(key: string, data: T): void {
  const env: CacheEnvelope<T> = {
    cachedAt: Date.now(),
    data,
  };
  try {
    localStorage.setItem(`${KEYS.cachePrefix}${key}`, JSON.stringify(env));
  } catch {
    // Prune oldest cache entries if localStorage is tight
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(KEYS.cachePrefix)) keysToRemove.push(k);
      }
      keysToRemove.slice(0, Math.ceil(keysToRemove.length / 2)).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(`${KEYS.cachePrefix}${key}`, JSON.stringify(env));
    } catch {
      // ignore
    }
  }
}
