import { BASE_URL } from '../constants.ts';
import type {
  CimaDocSeccion,
  CimaMedicamentoDetalle,
  CimaMedicamentoResumen,
  CommonMedEntry,
  CommonMedsBackup,
  LoadedMedicineBundle,
  SearchFilter,
} from '../types.ts';
import { parseLeafletSections } from '../utils/leafletParser.ts';
import { getCached, getOfflineSavedMed, setCached } from './storage.ts';

const CONFIGURED_PROXY = (import.meta.env.VITE_CIMA_PROXY_URL || '').trim().replace(/\/$/, '');
const CIMA_DIRECT_FALLBACK = 'https://cima.aemps.es/cima/rest';

let commonBackupPromise: Promise<CommonMedsBackup | null> | null = null;

export class OfflineDataUnavailableError extends Error {
  constructor(message = 'Sin conexión para consultar nuevos prospectos') {
    super(message);
    this.name = 'OfflineDataUnavailableError';
  }
}

function getEndpointBaseList(): string[] {
  const list: string[] = [];
  if (CONFIGURED_PROXY) {
    list.push(CONFIGURED_PROXY);
  }
  // Local Express proxy (/api/cima) works in dev and Node deployments
  if (typeof window !== 'undefined' && !window.location.hostname.endsWith('github.io')) {
    list.push('/api/cima');
  }
  list.push(CIMA_DIRECT_FALLBACK);
  return list;
}

async function fetchCimaJson<T>(pathWithQuery: string): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineDataUnavailableError();
  }

  const bases = getEndpointBaseList();
  let lastError: unknown = null;

  for (const base of bases) {
    try {
      const res = await fetch(`${base}${pathWithQuery}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new OfflineDataUnavailableError();
}

export async function getCommonMedsBackup(): Promise<CommonMedsBackup | null> {
  if (!commonBackupPromise) {
    commonBackupPromise = fetch(`${BASE_URL}data/common-meds.json`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as CommonMedsBackup;
      })
      .catch(() => null);
  }
  return commonBackupPromise;
}

export function applySearchFilter<T extends Pick<CimaMedicamentoResumen, 'receta' | 'generico'>>(
  items: T[],
  filter: SearchFilter,
): T[] {
  if (filter === 'otc') return items.filter((item) => !item.receta);
  if (filter === 'rx') return items.filter((item) => Boolean(item.receta));
  if (filter === 'generic') return items.filter((item) => Boolean(item.generico));
  return items;
}

function searchInBackup(
  backup: CommonMedsBackup | null,
  query: string,
  filter: SearchFilter,
): CimaMedicamentoResumen[] {
  if (!backup?.medicines?.length) return [];
  const q = query.trim().toLowerCase();
  const matches = backup.medicines
    .map((entry) => entry.detail)
    .filter((med) => {
      if (!q) return true;
      const cnMatch = med.presentaciones?.some((p) => p.cn === q);
      return (
        cnMatch ||
        med.nombre.toLowerCase().includes(q) ||
        (med.pactivos || '').toLowerCase().includes(q) ||
        (med.labtitular || '').toLowerCase().includes(q) ||
        med.nregistro === q
      );
    });
  return applySearchFilter(matches, filter);
}

export async function searchMedicines(
  rawQuery: string,
  filter: SearchFilter,
): Promise<{ results: CimaMedicamentoResumen[]; offlineSource: boolean; staleCache: boolean }> {
  const query = rawQuery.trim();
  const cacheKey = `search_${query.toLowerCase()}`;

  if (!query) {
    const backup = await getCommonMedsBackup();
    const list = applySearchFilter(
      (backup?.medicines || []).map((m) => m.detail),
      filter,
    );
    return { results: list, offlineSource: false, staleCache: false };
  }

  try {
    let rawResults: CimaMedicamentoResumen[] = [];

    if (/^\d{6}$/.test(query)) {
      const byCn = await fetchCimaJson<{ resultados?: CimaMedicamentoResumen[] }>(
        `/medicamentos?cn=${encodeURIComponent(query)}&pagina=1`,
      );
      rawResults = byCn.resultados || [];
    } else {
      const [byName, byActive] = await Promise.all([
        fetchCimaJson<{ resultados?: CimaMedicamentoResumen[] }>(
          `/medicamentos?nombre=${encodeURIComponent(query)}&pagina=1`,
        ).catch(() => ({ resultados: [] })),
        fetchCimaJson<{ resultados?: CimaMedicamentoResumen[] }>(
          `/medicamentos?practiv1=${encodeURIComponent(query)}&pagina=1`,
        ).catch(() => ({ resultados: [] })),
      ]);

      const merged = new Map<string, CimaMedicamentoResumen>();
      for (const item of [...(byName.resultados || []), ...(byActive.resultados || [])]) {
        if (item?.nregistro && !merged.has(item.nregistro)) {
          merged.set(item.nregistro, item);
        }
      }
      rawResults = Array.from(merged.values());

      if (rawResults.length === 0 && typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new OfflineDataUnavailableError();
      }
    }

    // Prioritize marketed medicines with segmented leaflets first
    rawResults.sort((a, b) => {
      const scoreA = (a.comerc ? 2 : 0) + (a.docs?.some((d) => d.tipo === 2 && d.secc) ? 1 : 0);
      const scoreB = (b.comerc ? 2 : 0) + (b.docs?.some((d) => d.tipo === 2 && d.secc) ? 1 : 0);
      return scoreB - scoreA;
    });

    const trimmed = rawResults.slice(0, 45);
    setCached(cacheKey, trimmed);
    return {
      results: applySearchFilter(trimmed, filter),
      offlineSource: false,
      staleCache: false,
    };
  } catch {
    // Check 10-min fresh cache first, then expired cache, then static backup
    const cached = getCached<CimaMedicamentoResumen[]>(cacheKey, true);
    if (cached) {
      return {
        results: applySearchFilter(cached.data, filter),
        offlineSource: true,
        staleCache: !cached.fresh,
      };
    }

    const backup = await getCommonMedsBackup();
    const localMatches = searchInBackup(backup, query, filter);
    if (localMatches.length > 0) {
      return { results: localMatches, offlineSource: true, staleCache: false };
    }

    throw new OfflineDataUnavailableError();
  }
}

export async function loadMedicineDetailAndLeaflet(nregistro: string): Promise<LoadedMedicineBundle> {
  const detailKey = `detail_${nregistro}`;
  const sectionsKey = `sections_${nregistro}`;

  // 1. Try Online first
  try {
    const [detail, sections] = await Promise.all([
      fetchCimaJson<CimaMedicamentoDetalle>(`/medicamento?nregistro=${encodeURIComponent(nregistro)}`),
      fetchCimaJson<CimaDocSeccion[]>(
        `/docSegmentado/contenido/2?nregistro=${encodeURIComponent(nregistro)}`,
      ).catch(() => [] as CimaDocSeccion[]),
    ]);

    if (!detail?.nregistro) {
      throw new Error('Medicamento no encontrado');
    }

    const validSections = Array.isArray(sections) ? sections : [];
    setCached(detailKey, detail);
    setCached(sectionsKey, validSections);

    return {
      detail,
      sections: validSections,
      parsed: parseLeafletSections(validSections, Boolean(detail.fotosensibilidad)),
      fromCache: false,
      offlineSource: false,
    };
  } catch {
    // 2. Fallback to 10-minute localStorage cache (or stale cache)
    const cachedDetail = getCached<CimaMedicamentoDetalle>(detailKey, true);
    const cachedSections = getCached<CimaDocSeccion[]>(sectionsKey, true);
    if (cachedDetail && cachedDetail.fresh) {
      const secs = cachedSections?.data || [];
      return {
        detail: cachedDetail.data,
        sections: secs,
        parsed: parseLeafletSections(secs, Boolean(cachedDetail.data.fotosensibilidad)),
        fromCache: true,
        offlineSource: true,
      };
    }

    // 3. Fallback to Botiquín saved offline copy
    const savedMed = getOfflineSavedMed(nregistro);
    if (savedMed) {
      return {
        detail: savedMed.detail,
        sections: savedMed.sections,
        parsed: parseLeafletSections(savedMed.sections, Boolean(savedMed.detail.fotosensibilidad)),
        fromCache: false,
        offlineSource: true,
      };
    }

    // 4. Fallback to static common-meds.json backup
    const backup = await getCommonMedsBackup();
    const backupEntry: CommonMedEntry | undefined = backup?.medicines.find(
      (m) => m.detail.nregistro === nregistro,
    );
    if (backupEntry) {
      return {
        detail: backupEntry.detail,
        sections: backupEntry.sections,
        parsed: parseLeafletSections(
          backupEntry.sections,
          Boolean(backupEntry.detail.fotosensibilidad),
        ),
        fromCache: false,
        offlineSource: true,
      };
    }

    // 5. Fallback to expired cache if present
    if (cachedDetail) {
      const secs = cachedSections?.data || [];
      return {
        detail: cachedDetail.data,
        sections: secs,
        parsed: parseLeafletSections(secs, Boolean(cachedDetail.data.fotosensibilidad)),
        fromCache: true,
        offlineSource: true,
      };
    }

    throw new OfflineDataUnavailableError();
  }
}
