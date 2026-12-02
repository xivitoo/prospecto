import { KOFI_CUP_SVG, KOFI_DONATION_URL } from '../constants.ts';

const INITIAL_DELAY_MS = 120_000; // 2 minutos
const REPEAT_DELAY_MS = 600_000; // 10 minutos

export class KofiManager {
  private toastEl: HTMLElement | null = null;
  private timerId: number | null = null;
  private nextShowAt: number;
  private visible = false;

  constructor() {
    this.nextShowAt = Date.now() + INITIAL_DELAY_MS;
    this.scheduleNextCheck(INITIAL_DELAY_MS);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handleVisibilityChange = (): void => {
    if (document.visibilityState !== 'visible' || this.visible) return;
    const remaining = this.nextShowAt - Date.now();
    if (remaining <= 0) {
      this.show();
    } else {
      this.scheduleNextCheck(remaining);
    }
  };

  private scheduleNextCheck(delayMs: number): void {
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.timerId = window.setTimeout(() => {
      this.timerId = null;
      if (document.visibilityState === 'visible') {
        this.show();
      }
    }, Math.max(0, delayMs));
  }

  private dismissAndReschedule(): void {
    this.visible = false;
    if (this.toastEl) {
      this.toastEl.remove();
      this.toastEl = null;
    }
    this.nextShowAt = Date.now() + REPEAT_DELAY_MS;
    this.scheduleNextCheck(REPEAT_DELAY_MS);
  }

  private show(): void {
    if (this.visible) return;
    this.visible = true;

    const wrapper = document.createElement('aside');
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', 'Apoyar a Prospecto by XivIoT');
    wrapper.className =
      'scale-text-scope fixed inset-x-3 bottom-[calc(132px+env(safe-area-inset-bottom,0px))] z-40 sm:inset-x-auto sm:right-5 sm:w-[360px] lg:bottom-20 lg:right-5';

    wrapper.innerHTML = `
      <div class="rounded-2xl border border-neutral-200 bg-white/95 p-4 shadow-2xl backdrop-blur-xl dark:border-neutral-800 dark:bg-[#171717]/95">
        <div class="flex items-start justify-between gap-2">
          <div class="flex min-w-0 items-start gap-2.5">
            <div class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-950 dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100">
              ${KOFI_CUP_SVG}
            </div>
            <div class="min-w-0">
              <p class="text-xs font-bold text-neutral-950 dark:text-neutral-100">
                Apoya Prospecto by XivIoT
              </p>
              <p class="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                Si esta herramienta te resulta útil, puedes ayudarnos a mantenerla gratuita y sin anuncios.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-kofi-close-x
            aria-label="Cerrar notificación de donación"
            class="-mr-1.5 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-neutral-500 transition duration-150 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:text-neutral-400 dark:hover:bg-[#1c1c1c] dark:hover:text-white dark:focus-visible:ring-white"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div class="mt-3 flex items-center gap-2">
          <a
            href="${KOFI_DONATION_URL}"
            target="_blank"
            rel="noopener noreferrer"
            data-kofi-donate
            aria-label="Donación en Ko-fi para Prospecto by XivIoT"
            class="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 text-xs font-semibold text-white transition duration-150 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-white"
          >
            ${KOFI_CUP_SVG}
            <span>Donación</span>
          </a>

          <button
            type="button"
            data-kofi-dismiss
            class="flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-xs font-semibold text-neutral-700 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-200 dark:hover:bg-neutral-800 dark:focus-visible:ring-white"
          >
            Ahora no
          </button>
        </div>
      </div>
    `;

    wrapper.querySelector('[data-kofi-close-x]')?.addEventListener('click', () => {
      this.dismissAndReschedule();
    });
    wrapper.querySelector('[data-kofi-dismiss]')?.addEventListener('click', () => {
      this.dismissAndReschedule();
    });
    wrapper.querySelector('[data-kofi-donate]')?.addEventListener('click', () => {
      this.dismissAndReschedule();
    });

    document.body.appendChild(wrapper);
    this.toastEl = wrapper;
  }

  public destroy(): void {
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.toastEl) {
      this.toastEl.remove();
      this.toastEl = null;
    }
  }
}
