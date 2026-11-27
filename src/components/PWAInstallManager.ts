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
          class="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-700/20 bg-emerald-700 px-3 text-xs font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 active:scale-[0.98] dark:border-[#6ee7b7]/30 dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30"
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
          class="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200 dark:hover:bg-[#343e52]"
        >
          <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
          <span>Instalar iOS</span>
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
      'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm';
    modal.innerHTML = `
      <div class="w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xl dark:border-[#343e52] dark:bg-[#242c3c]" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
        <h3 id="ios-install-title" class="text-base font-bold text-slate-900 dark:text-slate-100">Instalar Prospecto en iPhone o iPad</h3>
        <ol class="mt-3 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
          <li>1. Pulsa el botón <strong>Compartir</strong> en la barra inferior de Safari.</li>
          <li>2. Desliza hacia abajo y elige <strong>Añadir a pantalla de inicio</strong>.</li>
          <li>3. Confirma con <strong>Añadir</strong> para acceder incluso sin conexión.</li>
        </ol>
        <button
          type="button"
          data-close-ios
          class="mt-5 flex h-11 w-full items-center justify-center rounded-xl bg-emerald-700 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 active:scale-[0.98] dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30"
        >
          Entendido
        </button>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) this.closeIOSGuide();
    });
    modal.querySelector('[data-close-ios]')?.addEventListener('click', () => this.closeIOSGuide());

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
