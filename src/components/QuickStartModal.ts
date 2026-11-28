import { LOGO_URL, SEARCH_FILTERS } from '../constants.ts';
import type { SearchFilter } from '../types.ts';

export class QuickStartModal {
  private modalEl: HTMLElement | null = null;
  private onSelect: (filter: SearchFilter, initialQuery?: string) => void;

  constructor(onSelect: (filter: SearchFilter, initialQuery?: string) => void) {
    this.onSelect = onSelect;
  }

  public open(currentFilter: SearchFilter): void {
    this.close();
    const wrapper = document.createElement('div');
    wrapper.className =
      'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm';

    wrapper.innerHTML = `
      <div class="scale-text-scope w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-6 shadow-2xl dark:border-[#343e52] dark:bg-[#242c3c]" role="dialog" aria-modal="true" aria-label="Selector rápido de medicamentos">
        <div class="flex items-center justify-between gap-3">
          <div class="h-12 w-12 overflow-hidden rounded-2xl bg-black ring-1 ring-slate-200/60 dark:ring-[#343e52]">
            <img src="${LOGO_URL}" alt="Prospecto" class="h-full w-full object-cover" />
          </div>
          <button
            type="button"
            data-qs-close
            aria-label="Cerrar selector inicial"
            class="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-300 dark:hover:bg-[#343e52]"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <form data-qs-form class="mt-5">
          <label for="qs-input" class="block text-sm font-semibold text-slate-900 dark:text-slate-100">
            Buscar medicamento o Código Nacional
          </label>
          <div class="mt-2 flex gap-2">
            <input
              id="qs-input"
              type="search"
              placeholder="Ej. ibuprofeno, paracetamol, 650432"
              class="h-11 min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-[#343e52] dark:bg-[#1e2432] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              class="h-11 shrink-0 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 active:scale-[0.98] dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30"
            >
              Buscar
            </button>
          </div>
        </form>

        <div class="mt-5">
          <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Filtro de catálogo</div>
          <div class="mt-2 grid grid-cols-2 gap-2">
            ${SEARCH_FILTERS.map(
              (f) => `
              <button
                type="button"
                data-qs-filter="${f.id}"
                class="flex h-11 items-center justify-center rounded-xl border px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] ${
                  f.id === currentFilter
                    ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800 dark:border-[#6ee7b7]/40 dark:bg-[#6ee7b7]/15 dark:text-[#6ee7b7]'
                    : 'border-slate-200/80 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200 dark:hover:bg-[#343e52]'
                }"
              >
                ${f.label}
              </button>
            `,
            ).join('')}
          </div>
        </div>
      </div>
    `;

    wrapper.addEventListener('click', (e) => {
      if (e.target === wrapper) this.close();
    });

    wrapper.querySelector('[data-qs-close]')?.addEventListener('click', () => {
      this.onSelect(currentFilter);
      this.close();
    });

    wrapper.querySelector('[data-qs-form]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = wrapper.querySelector('#qs-input') as HTMLInputElement | null;
      const query = input?.value.trim() || '';
      this.onSelect(currentFilter, query);
      this.close();
    });

    wrapper.querySelectorAll<HTMLButtonElement>('[data-qs-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = (btn.dataset.qsFilter || 'all') as SearchFilter;
        const input = wrapper.querySelector('#qs-input') as HTMLInputElement | null;
        this.onSelect(filter, input?.value.trim() || undefined);
        this.close();
      });
    });

    document.body.appendChild(wrapper);
    this.modalEl = wrapper;
  }

  public close(): void {
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }
}
