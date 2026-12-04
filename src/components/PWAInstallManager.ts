import { LOGO_URL, renderBackToSuiteLink } from '../constants.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export class PWAInstallManager {
  private buttonSlot: HTMLElement;
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private isInstalled = false;
  private isIOS = false;
  private modalEl: HTMLElement | null = null;

  constructor(buttonSlot: HTMLElement) {
    this.buttonSlot = buttonSlot;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    this.isInstalled = isStandalone;

    const ua = window.navigator.userAgent.toLowerCase();
    this.isIOS = /iphone|ipad|ipod/.test(ua);

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e as BeforeInstallPromptEvent;
      this.render();
    });

    window.addEventListener('appinstalled', () => {
      this.isInstalled = true;
      this.deferredPrompt = null;
      this.render();
    });

    this.render();
  }

  public render(): void {
    if (this.isInstalled) {
      this.buttonSlot.innerHTML = '';
      return;
    }

    if (this.deferredPrompt) {
      this.buttonSlot.innerHTML = `
        <button
          type="button"
          data-pwa-install
          aria-label="Instalar aplicación"
          class="flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-neutral-900 px-3 text-xs font-semibold text-white shadow-md transition duration-150 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-white"
        >
          <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span>Instalar</span>
        </button>
      `;
      this.buttonSlot.querySelector('[data-pwa-install]')?.addEventListener('click', () => this.installNative());
      return;
    }

    if (this.isIOS) {
      this.buttonSlot.innerHTML = `
        <button
          type="button"
          data-pwa-ios
          aria-label="Cómo instalar en iOS"
          class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
        >
          <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
        </button>
      `;
      this.buttonSlot.querySelector('[data-pwa-ios]')?.addEventListener('click', () => this.openIOSGuide());
      return;
    }

    this.buttonSlot.innerHTML = '';
  }

  private async installNative(): Promise<void> {
    if (!this.deferredPrompt) return;
    await this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      this.isInstalled = true;
      this.deferredPrompt = null;
      this.render();
    }
  }

  private openIOSGuide(): void {
    this.closeIOSGuide();
    const modal = document.createElement('div');
    modal.className =
      'fixed inset-0 z-50 flex items-center justify-center bg-neutral-50/98 p-4 backdrop-blur-md dark:bg-[#0f0f0f]/98';
    modal.innerHTML = `
      <div class="scale-text-scope w-full max-w-sm rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#171717]" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
        <div class="mb-4 flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
            <div class="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-black ring-1 ring-neutral-200 dark:ring-neutral-800">
              <img src="${LOGO_URL}" alt="Prospecto by XivIoT" class="mono-filter h-full w-full object-cover" />
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            ${renderBackToSuiteLink(false)}
            <button
              type="button"
              data-close-ios-x
              aria-label="Cerrar"
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-700 transition duration-150 hover:bg-neutral-100 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>
        <h3 id="ios-install-title" class="text-base font-bold text-neutral-950 dark:text-neutral-100">Instalar Prospecto by XivIoT en iPhone o iPad</h3>
        <ol class="mt-3 space-y-2.5 text-sm text-neutral-600 dark:text-neutral-300">
          <li>1. Pulsa el botón <strong>Compartir</strong> en la barra inferior de Safari.</li>
          <li>2. Desliza hacia abajo y elige <strong>Añadir a pantalla de inicio</strong>.</li>
          <li>3. Confirma con <strong>Añadir</strong> para acceder incluso sin conexión.</li>
        </ol>
        <button
          type="button"
          data-close-ios
          class="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-neutral-900 text-sm font-semibold text-white transition duration-150 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-white"
        >
          Entendido
        </button>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) this.closeIOSGuide();
    });
    modal.querySelector('[data-close-ios]')?.addEventListener('click', () => this.closeIOSGuide());
    modal.querySelector('[data-close-ios-x]')?.addEventListener('click', () => this.closeIOSGuide());

    document.body.appendChild(modal);
    this.modalEl = modal;
  }

  private closeIOSGuide(): void {
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }
}
