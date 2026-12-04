import { LOGO_URL, renderBackToSuiteLink, SEARCH_FILTERS } from '../constants.ts';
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
      'fixed inset-0 z-50 flex items-center justify-center bg-neutral-50/98 p-4 backdrop-blur-md dark:bg-[#0f0f0f]/98';

    wrapper.innerHTML = `
      <div class="scale-text-scope w-full max-w-lg rounded-3xl border border-neutral-200 bg-white/95 p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#171717]/95" role="dialog" aria-modal="true" aria-label="Selector rápido de Prospecto by XivIoT">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2.5">
            <div class="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-black ring-1 ring-neutral-200 dark:ring-neutral-800">
              <img src="${LOGO_URL}" alt="Prospecto by XivIoT" class="mono-filter h-full w-full object-cover" />
            </div>
            <span class="min-w-0 truncate text-sm font-bold tracking-tight text-neutral-950 dark:text-neutral-100">Prospecto by XivIoT</span>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            ${renderBackToSuiteLink(false)}
            <button
              type="button"
              data-qs-close
              aria-label="Cerrar selector inicial"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-200 dark:hover:bg-neutral-800 dark:focus-visible:ring-white"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>

        <form data-qs-form class="mt-5">
          <label for="qs-input" class="block text-sm font-semibold text-neutral-950 dark:text-neutral-100">
            Buscar medicamento o Código Nacional
          </label>
          <div class="mt-2 flex gap-2">
            <input
              id="qs-input"
              type="search"
              placeholder="Ej. ibuprofeno, paracetamol, 650432"
              class="min-h-[46px] min-w-0 flex-1 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 dark:border-neutral-800 dark:bg-[#0f0f0f] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus-visible:ring-white"
            />
            <button
              type="submit"
              class="min-h-[46px] shrink-0 rounded-xl bg-neutral-900 px-4 text-sm font-semibold text-white transition duration-150 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-white"
            >
              Buscar
            </button>
          </div>
        </form>

        <div class="mt-5">
          <div class="text-xs font-medium text-neutral-500 dark:text-neutral-400">Filtro de catálogo</div>
          <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            ${SEARCH_FILTERS.map(
              (f) => `
              <button
                type="button"
                data-qs-filter="${f.id}"
                class="flex min-h-[44px] items-center justify-center rounded-xl border px-3 text-sm font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:focus-visible:ring-white ${
                  f.id === currentFilter
                    ? 'border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-200 dark:hover:bg-neutral-800'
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
