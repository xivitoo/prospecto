import { escapeHtml, formatShortMedName, getMedMonogram, SEARCH_FILTERS } from '../constants.ts';
import type {
  CimaMedicamentoResumen,
  CommonMedEntry,
  HistoryItem,
  PanelTab,
  SavedCabinetItem,
  SearchFilter,
} from '../types.ts';

export interface MedPanelCallbacks {
  onQueryChange: (query: string) => void;
  onFilterChange: (filter: SearchFilter) => void;
  onSelectMed: (nregistro: string) => void;
  onRemoveCabinet: (nregistro: string) => void;
  onRetryOnline: () => void;
  onSwitchToCabinetOrOffline: () => void;
}

export interface MedPanelState {
  tab: PanelTab;
  query: string;
  filter: SearchFilter;
  searching: boolean;
  searchErrorOffline: boolean;
  searchResults: CimaMedicamentoResumen[];
  commonMeds: CommonMedEntry[];
  cabinet: SavedCabinetItem[];
  history: HistoryItem[];
  selectedNregistro: string | null;
}

export class MedPanelContent {
  private container: HTMLElement;
  private callbacks: MedPanelCallbacks;
  private debounceTimer: number | null = null;
  private lastTab: PanelTab | null = null;

  constructor(container: HTMLElement, callbacks: MedPanelCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  private renderMedRow(params: {
    nregistro: string;
    nombre: string;
    subtitle: string;
    metaLine: string;
    formaNombre?: string;
    selected: boolean;
    extraRightHtml?: string;
  }): string {
    const mono = getMedMonogram(params.nombre, params.formaNombre);
    const activeRow = params.selected
      ? 'border-emerald-700/35 bg-emerald-50/70 dark:border-[#6ee7b7]/35 dark:bg-[#2a3346]'
      : 'border-slate-200/80 bg-white hover:bg-slate-50 dark:border-[#343e52] dark:bg-[#242c3c] dark:hover:bg-[#2a3346]';

    return `
      <div class="group flex items-stretch gap-2 rounded-2xl border p-2.5 transition active:scale-[0.99] ${activeRow}">
        <button
          type="button"
          data-select-med="${escapeHtml(params.nregistro)}"
          class="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-xl"
        >
          <div class="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border ${mono.bgClass} ${mono.borderClass}">
            <span class="text-xs font-bold tracking-tight ${mono.textClass}">${escapeHtml(mono.initials)}</span>
            <span class="text-[9px] font-medium leading-none opacity-80 ${mono.textClass}">${escapeHtml(mono.formShort)}</span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(formatShortMedName(params.nombre))}</div>
            ${
              params.subtitle
                ? `<div class="truncate text-xs text-slate-600 dark:text-slate-300">${escapeHtml(params.subtitle)}</div>`
                : ''
            }
            <div class="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">${escapeHtml(params.metaLine)}</div>
          </div>
        </button>
        ${params.extraRightHtml || ''}
      </div>
    `;
  }

  public render(state: MedPanelState): void {
    const searchInputEl = this.container.querySelector('#panel-search-input') as HTMLInputElement | null;
    const preserveFocus =
      state.tab === 'search' &&
      this.lastTab === 'search' &&
      searchInputEl !== null &&
      document.activeElement === searchInputEl;
    const selectionStart = searchInputEl?.selectionStart ?? state.query.length;

    this.lastTab = state.tab;

    if (state.tab === 'search') {
      this.renderSearchTab(state);
      if (preserveFocus) {
        const nextInput = this.container.querySelector('#panel-search-input') as HTMLInputElement | null;
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(selectionStart, selectionStart);
        }
      }
      return;
    }

    if (state.tab === 'frequent') {
      this.renderFrequentTab(state);
      return;
    }

    this.renderCabinetTab(state);
  }

  private renderSearchTab(state: MedPanelState): void {
    const listHtml = state.searching
      ? `<div class="flex flex-col items-center justify-center py-12 text-center">
          <div class="h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-700 dark:border-[#343e52] dark:border-t-[#6ee7b7]"></div>
          <p class="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">Buscando prospectos oficiales…</p>
        </div>`
      : state.searchErrorOffline
        ? `<div class="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-center dark:border-[#fde68a]/25 dark:bg-[#2a3346]">
            <p class="text-sm font-semibold text-slate-900 dark:text-slate-100">Sin conexión en este momento</p>
            <p class="mt-1 text-xs text-slate-600 dark:text-slate-300">No podemos consultar nuevos medicamentos fuera de tu dispositivo mientras estés Offline.</p>
            <div class="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" data-retry-online class="flex h-10 items-center justify-center rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30">Reintentar Online</button>
              <button type="button" data-open-offline class="flex h-10 items-center justify-center rounded-xl border border-slate-200/80 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#242c3c] dark:text-slate-200 dark:hover:bg-[#343e52]">Ver botiquín y respaldo Offline</button>
            </div>
          </div>`
        : state.searchResults.length === 0
          ? `<div class="rounded-2xl border border-slate-200/80 bg-white p-6 text-center dark:border-[#343e52] dark:bg-[#242c3c]">
              <p class="text-sm font-medium text-slate-800 dark:text-slate-200">No se han encontrado coincidencias</p>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Prueba con el principio activo, otro nombre comercial o un Código Nacional de 6 dígitos.</p>
            </div>`
          : `<div class="space-y-2">
              ${state.searchResults
                .map((med) => {
                  const metaParts = [
                    med.labtitular || '',
                    med.receta ? 'Con receta' : 'Sin receta',
                    med.generico ? 'Genérico' : '',
                  ].filter(Boolean);
                  return this.renderMedRow({
                    nregistro: med.nregistro,
                    nombre: med.nombre,
                    subtitle: med.pactivos || '',
                    metaLine: metaParts.join(' · '),
                    formaNombre:
                      med.formaFarmaceuticaSimplificada?.nombre || med.formaFarmaceutica?.nombre,
                    selected: med.nregistro === state.selectedNregistro,
                  });
                })
                .join('')}
            </div>`;

    this.container.innerHTML = `
      <div class="space-y-3">
        <div class="relative">
          <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input
            id="panel-search-input"
            type="search"
            value="${escapeHtml(state.query)}"
            placeholder="Medicamento, principio activo o CN (6 dígitos)"
            autocomplete="off"
            class="h-11 w-full rounded-xl border border-slate-200/80 bg-white pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-[#343e52] dark:bg-[#1e2432] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          ${
            state.query
              ? `<button type="button" data-clear-search aria-label="Limpiar búsqueda" class="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#2a3346] dark:hover:text-slate-200">
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>`
              : ''
          }
        </div>

        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filtros rápidos">
          ${SEARCH_FILTERS.map(
            (f) => `
            <button
              type="button"
              data-filter-btn="${f.id}"
              class="flex h-9 items-center justify-center whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] ${
                state.filter === f.id
                  ? 'border-emerald-700/30 bg-emerald-700 text-white dark:border-[#6ee7b7]/35 dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7]'
                  : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-300 dark:hover:bg-[#343e52]'
              }"
            >
              ${f.label}
            </button>
          `,
          ).join('')}
        </div>

        ${listHtml}
      </div>
    `;

    const inputEl = this.container.querySelector('#panel-search-input') as HTMLInputElement | null;
    inputEl?.addEventListener('input', () => {
      const value = inputEl.value;
      if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
      this.debounceTimer = window.setTimeout(() => {
        this.callbacks.onQueryChange(value);
      }, 280);
    });

    this.container.querySelector('[data-clear-search]')?.addEventListener('click', () => {
      this.callbacks.onQueryChange('');
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-filter-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onFilterChange((btn.dataset.filterBtn || 'all') as SearchFilter);
      });
    });

    this.bindSharedRowEvents();
  }

  private renderFrequentTab(state: MedPanelState): void {
    if (state.commonMeds.length === 0) {
      this.container.innerHTML = `
        <div class="rounded-2xl border border-slate-200/80 bg-white p-6 text-center dark:border-[#343e52] dark:bg-[#242c3c]">
          <p class="text-sm font-medium text-slate-800 dark:text-slate-200">Cargando medicamentos frecuentes…</p>
        </div>
      `;
      return;
    }

    this.container.innerHTML = `
      <div class="space-y-2">
        <p class="px-1 text-xs text-slate-500 dark:text-slate-400">
          Prospectos oficiales precargados para consulta inmediata incluso Offline.
        </p>
        ${state.commonMeds
          .map((entry) => {
            const med = entry.detail;
            const meta = [entry.category, med.receta ? 'Con receta' : 'Sin receta'].join(' · ');
            return this.renderMedRow({
              nregistro: med.nregistro,
              nombre: med.nombre,
              subtitle: med.pactivos || '',
              metaLine: meta,
              formaNombre:
                med.formaFarmaceuticaSimplificada?.nombre || med.formaFarmaceutica?.nombre,
              selected: med.nregistro === state.selectedNregistro,
            });
          })
          .join('')}
      </div>
    `;
    this.bindSharedRowEvents();
  }

  private renderCabinetTab(state: MedPanelState): void {
    const savedHtml =
      state.cabinet.length === 0
        ? `<div class="rounded-2xl border border-slate-200/80 bg-white p-5 text-center dark:border-[#343e52] dark:bg-[#242c3c]">
            <p class="text-sm font-semibold text-slate-900 dark:text-slate-100">Tu botiquín está vacío</p>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Abre cualquier medicamento y pulsa <strong>Guardar</strong> para tener su prospecto siempre disponible sin conexión.</p>
          </div>`
        : `<div class="space-y-2">
            ${state.cabinet
              .map((item) =>
                this.renderMedRow({
                  nregistro: item.nregistro,
                  nombre: item.nombre,
                  subtitle: item.pactivos,
                  metaLine: `${item.tag} · ${item.receta ? 'Con receta' : 'Sin receta'}`,
                  formaNombre: item.formaNombre,
                  selected: item.nregistro === state.selectedNregistro,
                  extraRightHtml: `
                    <button
                      type="button"
                      data-remove-cabinet="${escapeHtml(item.nregistro)}"
                      aria-label="Quitar del botiquín"
                      class="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-[#fda4af]/15 dark:hover:text-[#fda4af]"
                    >
                      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    </button>
                  `,
                }),
              )
              .join('')}
          </div>`;

    const historyHtml =
      state.history.length > 0
        ? `
          <div class="pt-4">
            <h3 class="mb-2 px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">Consultados recientemente</h3>
            <div class="space-y-2">
              ${state.history
                .map((h) =>
                  this.renderMedRow({
                    nregistro: h.nregistro,
                    nombre: h.nombre,
                    subtitle: h.pactivos,
                    metaLine: `Reg. ${h.nregistro}`,
                    formaNombre: h.formaNombre,
                    selected: h.nregistro === state.selectedNregistro,
                  }),
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    this.container.innerHTML = `
      <div class="space-y-3">
        <div class="px-1 text-xs text-slate-500 dark:text-slate-400">
          Botiquín guardado en este dispositivo (${state.cabinet.length})
        </div>
        ${savedHtml}
        ${historyHtml}
      </div>
    `;

    this.bindSharedRowEvents();
    this.container.querySelectorAll<HTMLButtonElement>('[data-remove-cabinet]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nreg = btn.dataset.removeCabinet;
        if (nreg) this.callbacks.onRemoveCabinet(nreg);
      });
    });
  }

  private bindSharedRowEvents(): void {
    this.container.querySelectorAll<HTMLButtonElement>('[data-select-med]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nreg = btn.dataset.selectMed;
        if (nreg) this.callbacks.onSelectMed(nreg);
      });
    });

    this.container.querySelector('[data-retry-online]')?.addEventListener('click', () => {
      this.callbacks.onRetryOnline();
    });

    this.container.querySelector('[data-open-offline]')?.addEventListener('click', () => {
      this.callbacks.onSwitchToCabinetOrOffline();
    });
  }
}
