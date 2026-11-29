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
    metaHtml: string;
    formaNombre?: string;
    selected: boolean;
    extraRightHtml?: string;
  }): string {
    const mono = getMedMonogram(params.nombre, params.formaNombre);
    const activeRow = params.selected
      ? 'bg-neutral-100 dark:bg-[#1c1c1c]'
      : 'bg-transparent hover:bg-neutral-50 dark:hover:bg-[#1c1c1c]/70';

    return `
      <div class="group flex min-h-[62px] items-center gap-2 px-3 py-2.5 transition duration-150 ${activeRow}">
        <button
          type="button"
          data-select-med="${escapeHtml(params.nregistro)}"
          class="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-xl text-left transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:focus-visible:ring-white"
        >
          <div class="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border ${mono.bgClass} ${mono.borderClass}">
            <span class="text-xs font-bold tracking-tight ${mono.textClass}">${escapeHtml(mono.initials)}</span>
            <span class="text-[9px] font-medium leading-none opacity-80 ${mono.textClass}">${escapeHtml(mono.formShort)}</span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm font-semibold text-neutral-950 dark:text-neutral-100">${escapeHtml(formatShortMedName(params.nombre))}</div>
            ${
              params.subtitle
                ? `<div class="truncate text-xs text-neutral-600 dark:text-neutral-300">${escapeHtml(params.subtitle)}</div>`
                : ''
            }
            <div class="mt-0.5 truncate text-[11px] text-neutral-500 dark:text-neutral-400">${params.metaHtml}</div>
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
          <div class="h-7 w-7 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-950 dark:border-neutral-700 dark:border-t-white"></div>
          <p class="mt-3 text-xs font-medium text-neutral-500 dark:text-neutral-400">Buscando prospectos oficiales…</p>
        </div>`
      : state.searchErrorOffline
        ? `<div class="rounded-2xl border border-neutral-200 bg-white/95 p-4 text-center dark:border-neutral-800 dark:bg-[#171717]/95">
            <p class="text-sm font-semibold text-neutral-950 dark:text-neutral-100">Sin conexión en este momento</p>
            <p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">No podemos consultar nuevos medicamentos fuera de tu dispositivo mientras estés Offline.</p>
            <div class="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" data-retry-online class="flex min-h-[44px] items-center justify-center rounded-xl bg-neutral-900 px-3.5 text-xs font-semibold text-white transition duration-150 hover:bg-neutral-800 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200">Reintentar Online</button>
              <button type="button" data-open-offline class="flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-xs font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100 dark:hover:bg-neutral-800">Ver botiquín y respaldo Offline</button>
            </div>
          </div>`
        : state.searchResults.length === 0
          ? `<div class="rounded-2xl border border-neutral-200 bg-white/95 p-6 text-center dark:border-neutral-800 dark:bg-[#171717]/95">
              <p class="text-sm font-medium text-neutral-950 dark:text-neutral-100">No se han encontrado coincidencias</p>
              <p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Prueba con el principio activo, otro nombre comercial o un Código Nacional de 6 dígitos.</p>
            </div>`
          : `<div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white/95 divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#171717]/95 dark:divide-neutral-800">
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
                    metaHtml: escapeHtml(metaParts.join(' · ')),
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
          <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input
            id="panel-search-input"
            type="search"
            value="${escapeHtml(state.query)}"
            placeholder="Medicamento, principio activo o CN (6 dígitos)"
            autocomplete="off"
            class="min-h-[46px] w-full rounded-xl border border-neutral-200 bg-white pl-10 pr-11 text-sm text-neutral-950 placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 dark:border-neutral-800 dark:bg-[#0f0f0f] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus-visible:ring-white"
          />
          ${
            state.query
              ? `<button type="button" data-clear-search aria-label="Limpiar búsqueda" class="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-neutral-400 transition duration-150 hover:bg-neutral-100 hover:text-neutral-950 dark:hover:bg-[#1c1c1c] dark:hover:text-white">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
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
              class="flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:focus-visible:ring-white ${
                state.filter === f.id
                  ? 'border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-300 dark:hover:bg-neutral-800'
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
        <div class="rounded-2xl border border-neutral-200 bg-white/95 p-6 text-center dark:border-neutral-800 dark:bg-[#171717]/95">
          <p class="text-sm font-medium text-neutral-950 dark:text-neutral-100">Cargando medicamentos frecuentes…</p>
        </div>
      `;
      return;
    }

    this.container.innerHTML = `
      <div class="space-y-3">
        <p class="px-1 text-xs text-neutral-500 dark:text-neutral-400">
          Prospectos oficiales precargados para consulta inmediata incluso Offline.
        </p>
        <div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white/95 divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#171717]/95 dark:divide-neutral-800">
          ${state.commonMeds
            .map((entry) => {
              const med = entry.detail;
              const meta = [entry.category, med.receta ? 'Con receta' : 'Sin receta'].join(' · ');
              return this.renderMedRow({
                nregistro: med.nregistro,
                nombre: med.nombre,
                subtitle: med.pactivos || '',
                metaHtml: escapeHtml(meta),
                formaNombre:
                  med.formaFarmaceuticaSimplificada?.nombre || med.formaFarmaceutica?.nombre,
                selected: med.nregistro === state.selectedNregistro,
              });
            })
            .join('')}
        </div>
      </div>
    `;
    this.bindSharedRowEvents();
  }

  private renderCabinetTab(state: MedPanelState): void {
    const savedHtml =
      state.cabinet.length === 0
        ? `<div class="rounded-2xl border border-neutral-200 bg-white/95 p-5 text-center dark:border-neutral-800 dark:bg-[#171717]/95">
            <p class="text-sm font-semibold text-neutral-950 dark:text-neutral-100">Tu botiquín está vacío</p>
            <p class="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Abre cualquier medicamento y pulsa <strong>Guardar</strong> para tener su prospecto siempre disponible sin conexión.</p>
          </div>`
        : `<div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white/95 divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#171717]/95 dark:divide-neutral-800">
            ${state.cabinet
              .map((item) =>
                this.renderMedRow({
                  nregistro: item.nregistro,
                  nombre: item.nombre,
                  subtitle: item.pactivos,
                  metaHtml: `<span class="mono-filter inline-block">${escapeHtml(item.tag)}</span> · ${item.receta ? 'Con receta' : 'Sin receta'}`,
                  formaNombre: item.formaNombre,
                  selected: item.nregistro === state.selectedNregistro,
                  extraRightHtml: `
                    <button
                      type="button"
                      data-remove-cabinet="${escapeHtml(item.nregistro)}"
                      aria-label="Quitar del botiquín"
                      class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-neutral-400 transition duration-150 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:hover:bg-[#1c1c1c] dark:hover:text-white dark:focus-visible:ring-white"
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
            <h3 class="mb-2 px-1 text-xs font-semibold text-neutral-500 dark:text-neutral-400">Consultados recientemente</h3>
            <div class="overflow-hidden rounded-2xl border border-neutral-200 bg-white/95 divide-y divide-neutral-100 dark:border-neutral-800 dark:bg-[#171717]/95 dark:divide-neutral-800">
              ${state.history
                .map((h) =>
                  this.renderMedRow({
                    nregistro: h.nregistro,
                    nombre: h.nombre,
                    subtitle: h.pactivos,
                    metaHtml: `<span class="font-mono-tabular">Reg. ${escapeHtml(h.nregistro)}</span>`,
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
        <div class="px-1 text-xs text-neutral-500 dark:text-neutral-400">
          Botiquín guardado en este dispositivo (<span class="font-mono-tabular">${state.cabinet.length}</span>)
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
