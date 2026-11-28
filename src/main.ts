import './index.css';
import { LeafletViewer } from './components/LeafletViewer.ts';
import { MedPanelContent } from './components/MedPanelContent.ts';
import { PWAInstallManager } from './components/PWAInstallManager.ts';
import { QuickStartModal } from './components/QuickStartModal.ts';
import { VoiceReaderBar } from './components/VoiceReaderBar.ts';
import {
  BASE_URL,
  formatShortMedName,
  LOGO_URL,
  VIEWER_TABS,
} from './constants.ts';
import {
  getCommonMedsBackup,
  loadMedicineDetailAndLeaflet,
  OfflineDataUnavailableError,
  searchMedicines,
} from './services/cimaService.ts';
import {
  getCabinetItems,
  getHistoryItems,
  getInitialFilter,
  getLastMed,
  getStoredFontSize,
  getStoredTheme,
  hasPriorUserSession,
  isInCabinet,
  recordHistory,
  removeFromCabinet,
  saveFontSize,
  saveInitialFilter,
  saveLastMed,
  saveTheme,
  saveToCabinet,
  setQuickStarted,
} from './services/storage.ts';
import type {
  CimaMedicamentoResumen,
  CommonMedEntry,
  ConnectionState,
  LoadedMedicineBundle,
  PanelTab,
  SearchFilter,
  SheetHeight,
  ThemeMode,
  ViewerSectionTab,
} from './types.ts';

const DEFAULT_TITLE = 'Prospecto — Prospectos oficiales de medicamentos en lectura clara';

interface AppState {
  theme: ThemeMode;
  fontSize: number;
  connection: ConnectionState;
  panelTab: PanelTab;
  searchQuery: string;
  searchFilter: SearchFilter;
  searching: boolean;
  searchErrorOffline: boolean;
  searchResults: CimaMedicamentoResumen[];
  commonMeds: CommonMedEntry[];
  selectedNregistro: string | null;
  loadedBundle: LoadedMedicineBundle | null;
  viewerTab: ViewerSectionTab;
  sheetHeight: SheetHeight;
}

class ProspectoApp {
  private root: HTMLElement;
  private state: AppState;
  private panelDesktop: MedPanelContent | null = null;
  private panelMobile: MedPanelContent | null = null;
  private viewer: LeafletViewer | null = null;
  private voiceDesktop: VoiceReaderBar | null = null;
  private voiceMobile: VoiceReaderBar | null = null;
  private quickStartModal: QuickStartModal;
  private isLgViewport = window.matchMedia('(min-width: 1024px)').matches;

  constructor(root: HTMLElement) {
    this.root = root;
    const initialTheme = getStoredTheme();
    const initialFont = getStoredFontSize();
    saveTheme(initialTheme);
    saveFontSize(initialFont);

    this.state = {
      theme: initialTheme,
      fontSize: initialFont,
      connection: navigator.onLine ? 'online' : 'offline',
      panelTab: 'search',
      searchQuery: '',
      searchFilter: getInitialFilter(),
      searching: false,
      searchErrorOffline: false,
      searchResults: [],
      commonMeds: [],
      selectedNregistro: null,
      loadedBundle: null,
      viewerTab: 'resumen',
      sheetHeight: 'mid',
    };

    this.quickStartModal = new QuickStartModal((filter, query) => {
      setQuickStarted(filter);
      this.state.searchFilter = filter;
      this.state.panelTab = 'search';
      if (query !== undefined) {
        this.state.searchQuery = query;
      }
      if (!this.isLgViewport) {
        this.setSheetHeight('mid');
      }
      this.runSearch(this.state.searchQuery);
      this.syncTabsUI();
    });

    this.setupServiceWorker();
    this.boot();
  }

  private setupServiceWorker(): void {
    if (!('serviceWorker' in navigator)) return;

    if (import.meta.env.PROD) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register(`${BASE_URL}sw.js`, { scope: BASE_URL })
          .catch(() => undefined);
      });
    } else {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
    }
  }

  private async boot(): Promise<void> {
    const urlParams = new URLSearchParams(window.location.search);
    const medParam = urlParams.get('med')?.trim() || null;
    const savedLastMed = getLastMed();
    const targetMed = medParam || savedLastMed;
    const shouldShowBootSplash = Boolean(targetMed) || hasPriorUserSession();

    if (shouldShowBootSplash) {
      this.renderBootSpinner();
    }

    const backup = await getCommonMedsBackup();
    this.state.commonMeds = backup?.medicines || [];
    this.state.searchResults = (backup?.medicines || []).map((m) => m.detail);

    if (targetMed) {
      await this.loadMedicine(targetMed, true);
    }

    this.mountShell();
    this.bindGlobalListeners();
    this.syncAllPanels();

    if (this.state.loadedBundle) {
      this.renderLoadedMedicine();
    } else if (targetMed) {
      this.viewer?.renderOfflineError(() => this.openOfflineBackupView());
    } else {
      this.viewer?.renderEmpty();
    }
  }

  private renderBootSpinner(): void {
    this.root.innerHTML = `
      <div class="flex min-h-dvh flex-col items-center justify-center bg-slate-50 p-6 dark:bg-[#1e2432]">
        <div class="h-20 w-20 overflow-hidden rounded-3xl bg-black shadow-lg ring-1 ring-slate-200/80 dark:ring-[#343e52]">
          <img src="${LOGO_URL}" alt="Prospecto" class="h-full w-full object-cover" />
        </div>
        <div class="mt-6 h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-700 dark:border-[#343e52] dark:border-t-[#6ee7b7]" aria-label="Cargando prospecto"></div>
      </div>
    `;
  }

  private mountShell(): void {
    const isDesktop = this.isLgViewport;
    const activeVoiceState = this.state.loadedBundle;

    this.root.innerHTML = `
      <div class="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#1e2432] dark:text-slate-100">
        <!-- Panel lateral izquierdo en escritorio -->
        <aside class="hidden h-dvh w-[400px] shrink-0 flex-col border-r border-slate-200/80 bg-white lg:flex xl:w-[440px] 2xl:w-[460px] dark:border-[#343e52] dark:bg-[#242c3c]">
          <div class="flex items-center justify-between border-b border-slate-200/70 px-4 py-3 pt-safe-overlay dark:border-[#343e52]">
            <div class="h-11 w-11 overflow-hidden rounded-xl bg-black ring-1 ring-slate-200/80 dark:ring-[#343e52]">
              <img src="${LOGO_URL}" alt="Prospecto" class="h-full w-full object-cover" />
            </div>
          </div>

          <div id="desktop-panel-scroll" class="native-scroll scale-text-scope flex-1 overflow-y-auto bg-slate-50/70 p-3.5 dark:bg-[#1e2432]/50"></div>

          <div id="desktop-voice-slot" class="border-t border-slate-200/70 px-3 py-2 dark:border-[#343e52] ${activeVoiceState ? '' : 'hidden'}"></div>

          <nav aria-label="Navegación principal" class="grid grid-cols-3 border-t border-slate-200/80 bg-white pb-safe-bar dark:border-[#343e52] dark:bg-[#242c3c]">
            ${this.renderTabButtonsHtml('desktop')}
          </nav>
        </aside>

        <!-- Área principal del visor -->
        <div class="relative flex min-w-0 flex-1 flex-col bg-slate-50 dark:bg-[#1e2432]">
          <!-- Barra flotante superior -->
          <header class="z-20 border-b border-slate-200/80 bg-white/90 px-3 py-2.5 pt-safe-overlay backdrop-blur-md sm:px-5 dark:border-[#343e52] dark:bg-[#1e2432]/90">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  data-open-quickstart
                  aria-label="Abrir buscador y filtro inicial"
                  class="flex h-10 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#242c3c] dark:text-slate-200 dark:hover:bg-[#2a3346]"
                >
                  <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <span class="whitespace-nowrap">Filtro rápido</span>
                </button>

                <!-- Selector grande de 1 toque en línea en xl: -->
                <div class="hidden xl:flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-[#343e52] dark:bg-[#242c3c]" role="tablist" aria-label="Secciones del prospecto">
                  ${this.renderViewerTabsHtml()}
                </div>
              </div>

              <div class="flex items-center gap-1.5">
                <div class="flex items-center rounded-xl border border-slate-200/80 bg-slate-50 p-0.5 dark:border-[#343e52] dark:bg-[#242c3c]">
                  <button
                    type="button"
                    data-font-dec
                    aria-label="Reducir tamaño de texto"
                    class="flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold text-slate-700 transition hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:text-slate-200 dark:hover:bg-[#2a3346]"
                  >
                    A−
                  </button>
                  <button
                    type="button"
                    data-font-inc
                    aria-label="Aumentar tamaño de texto"
                    class="flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold text-slate-700 transition hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:text-slate-200 dark:hover:bg-[#2a3346]"
                  >
                    A+
                  </button>
                </div>

                <button
                  type="button"
                  data-toggle-theme
                  aria-label="Cambiar entre modo claro y oscuro"
                  class="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#242c3c] dark:text-slate-200 dark:hover:bg-[#2a3346]"
                >
                  ${this.renderThemeIconHtml()}
                </button>

                <div id="pwa-install-slot"></div>
              </div>
            </div>

            <!-- Selector de 1 toque justo debajo en móvil/tablet (< xl) -->
            <div class="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 xl:hidden dark:border-[#343e52] dark:bg-[#242c3c]" role="tablist" aria-label="Secciones del prospecto">
              ${this.renderViewerTabsHtml()}
            </div>

            <!-- Línea discreta de estado (sin mencionar la palabra prohibida) -->
            <div class="scale-text-scope mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span data-status-line>${this.getStatusLineText()}</span>
              <span class="font-mono-tabular hidden sm:inline" data-font-readout>${this.state.fontSize}px</span>
            </div>
          </header>

          <!-- Visor legible del prospecto -->
          <main
            id="leaflet-scroll-container"
            class="native-scroll scale-text-scope flex-1 overflow-y-auto px-3.5 py-5 pb-36 sm:px-6 lg:px-8 lg:pb-10"
          ></main>

          <!-- Minicontrol de voz en móvil -->
          <div id="mobile-voice-slot" class="pointer-events-auto fixed bottom-[64px] left-2 right-2 z-20 lg:hidden ${activeVoiceState ? '' : 'hidden'}"></div>
        </div>

        <!-- Hoja inferior deslizable móvil (< lg) -->
        <section
          id="mobile-bottom-sheet"
          aria-label="Panel de búsqueda y botiquín"
          class="fixed left-0 right-0 bottom-[60px] z-30 flex flex-col rounded-t-3xl border-t border-slate-200/90 bg-slate-50 shadow-2xl transition-[height] duration-200 ease-out lg:hidden dark:border-[#343e52] dark:bg-[#242c3c]"
          style="height: ${this.getSheetCssHeight()};"
        >
          <div
            id="sheet-drag-handle"
            class="flex shrink-0 cursor-grab touch-none items-center justify-between px-4 py-2.5 active:cursor-grabbing"
          >
            <div class="flex items-center gap-2">
              <div class="h-8 w-8 overflow-hidden rounded-lg bg-black ring-1 ring-slate-200/60 dark:ring-[#343e52]">
                <img src="${LOGO_URL}" alt="Prospecto" class="h-full w-full object-cover" />
              </div>
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-200" data-sheet-title>${this.getSheetTitle()}</span>
            </div>

            <div class="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-[#343e52]"></div>

            <button
              type="button"
              data-sheet-toggle
              aria-label="Cambiar altura del panel"
              class="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 transition hover:bg-slate-100 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200"
            >
              <svg id="sheet-chevron" class="h-4 w-4 transition-transform ${this.state.sheetHeight === 'min' ? 'rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          </div>

          <div id="mobile-panel-scroll" class="native-scroll scale-text-scope flex-1 overflow-y-auto px-3 pb-4"></div>
        </section>

        <!-- Barra inferior fija de 3 pestañas nativas en móvil -->
        <nav
          aria-label="Navegación móvil"
          class="fixed bottom-0 left-0 right-0 z-40 grid h-[60px] grid-cols-3 border-t border-slate-200/90 bg-white/95 pb-safe-bar backdrop-blur-md lg:hidden dark:border-[#343e52] dark:bg-[#242c3c]/95"
        >
          ${this.renderTabButtonsHtml('mobile')}
        </nav>
      </div>
    `;

    const desktopPanelEl = document.getElementById('desktop-panel-scroll')!;
    const mobilePanelEl = document.getElementById('mobile-panel-scroll')!;
    const viewerEl = document.getElementById('leaflet-scroll-container')!;
    const desktopVoiceEl = document.getElementById('desktop-voice-slot')!;
    const mobileVoiceEl = document.getElementById('mobile-voice-slot')!;
    const pwaSlotEl = document.getElementById('pwa-install-slot')!;

    const panelCallbacks = {
      onQueryChange: (q: string) => {
        this.state.searchQuery = q;
        this.runSearch(q);
      },
      onFilterChange: (f: SearchFilter) => {
        this.state.searchFilter = f;
        saveInitialFilter(f);
        setQuickStarted(f);
        this.runSearch(this.state.searchQuery);
      },
      onSelectMed: (nreg: string) => {
        this.selectAndLoadMedicine(nreg);
      },
      onRemoveCabinet: (nreg: string) => {
        removeFromCabinet(nreg);
        this.syncAllPanels();
        if (this.state.loadedBundle?.detail.nregistro === nreg) {
          this.viewer?.updateSavedState(undefined);
        }
      },
      onRetryOnline: () => {
        this.runSearch(this.state.searchQuery);
      },
      onSwitchToCabinetOrOffline: () => {
        this.openOfflineBackupView();
      },
    };

    this.panelDesktop = new MedPanelContent(desktopPanelEl, panelCallbacks);
    this.panelMobile = new MedPanelContent(mobilePanelEl, panelCallbacks);

    this.viewer = new LeafletViewer(viewerEl, {
      onSaveCabinet: (tag: string) => {
        if (!this.state.loadedBundle) return;
        saveToCabinet(this.state.loadedBundle.detail, this.state.loadedBundle.sections, tag);
        const saved = isInCabinet(this.state.loadedBundle.detail.nregistro);
        this.viewer?.updateSavedState(saved);
        this.syncAllPanels();
      },
      onRemoveCabinet: (nregistro: string) => {
        removeFromCabinet(nregistro);
        this.viewer?.updateSavedState(undefined);
        this.syncAllPanels();
      },
      onRetryOnline: () => {
        const target = this.state.selectedNregistro || getLastMed();
        if (target) this.selectAndLoadMedicine(target);
      },
      onOpenOfflineBackup: () => {
        this.openOfflineBackupView();
      },
    });

    this.voiceDesktop = new VoiceReaderBar(desktopVoiceEl);
    this.voiceMobile = new VoiceReaderBar(mobileVoiceEl);
    new PWAInstallManager(pwaSlotEl);

    if (!isDesktop && this.state.loadedBundle) {
      this.setSheetHeight('min');
    }

    this.bindShellEvents();
  }

  private renderThemeIconHtml(): string {
    if (this.state.theme === 'dark') {
      return `<svg class="h-4 w-4 text-[#fde68a]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
    }
    return `<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
  }

  private renderViewerTabsHtml(): string {
    return VIEWER_TABS.map((t) => {
      const active = this.state.viewerTab === t.id;
      const activeTone =
        t.id === 'como-tomar'
          ? 'bg-white text-emerald-800 shadow-sm dark:bg-[#2a3346] dark:text-[#6ee7b7]'
          : t.id === 'efectos'
            ? 'bg-white text-rose-800 shadow-sm dark:bg-[#2a3346] dark:text-[#fda4af]'
            : t.id === 'avisos'
              ? 'bg-white text-amber-800 shadow-sm dark:bg-[#2a3346] dark:text-[#fde68a]'
              : 'bg-white text-sky-800 shadow-sm dark:bg-[#2a3346] dark:text-[#93c5fd]';
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${active}"
          data-viewer-tab="${t.id}"
          class="flex h-9 items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] ${
            active
              ? activeTone
              : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#2a3346]/60 dark:hover:text-slate-100'
          }"
        >
          ${t.label}
        </button>
      `;
    }).join('');
  }

  private renderTabButtonsHtml(platform: 'desktop' | 'mobile'): string {
    const tabs: { id: PanelTab; label: string; icon: string }[] = [
      {
        id: 'search',
        label: 'Buscar',
        icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      },
      {
        id: 'frequent',
        label: 'Frecuentes',
        icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
      },
      {
        id: 'cabinet',
        label: 'Botiquín',
        icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
      },
    ];

    return tabs
      .map((t) => {
        const active = this.state.panelTab === t.id;
        return `
        <button
          type="button"
          data-panel-tab="${t.id}"
          data-tab-platform="${platform}"
          class="flex min-h-[44px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] ${
            active
              ? 'text-emerald-700 dark:text-[#6ee7b7]'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }"
        >
          ${t.icon}
          <span>${t.label}</span>
        </button>
      `;
      })
      .join('');
  }

  private getStatusLineText(): string {
    if (this.state.connection === 'offline' || this.state.loadedBundle?.offlineSource) {
      return 'Offline · Botiquín y respaldo local';
    }
    return 'Online · Prospectos oficiales';
  }

  private getSheetTitle(): string {
    if (this.state.panelTab === 'frequent') return 'Medicamentos frecuentes';
    if (this.state.panelTab === 'cabinet') return 'Botiquín guardado';
    return 'Buscar medicamento';
  }

  private getSheetCssHeight(): string {
    if (this.state.sheetHeight === 'min') return '54px';
    if (this.state.sheetHeight === 'full') return '82dvh';
    return '52dvh';
  }

  private setSheetHeight(height: SheetHeight): void {
    this.state.sheetHeight = height;
    const sheet = document.getElementById('mobile-bottom-sheet');
    const chevron = document.getElementById('sheet-chevron');
    if (sheet) {
      sheet.style.height = this.getSheetCssHeight();
    }
    if (chevron) {
      chevron.classList.toggle('rotate-180', height === 'min');
    }
  }

  private bindShellEvents(): void {
    document.querySelector('[data-open-quickstart]')?.addEventListener('click', () => {
      this.quickStartModal.open(this.state.searchFilter);
    });

    document.querySelector('[data-font-dec]')?.addEventListener('click', () => {
      this.state.fontSize = Math.max(14, this.state.fontSize - 1);
      saveFontSize(this.state.fontSize);
      const readout = document.querySelector('[data-font-readout]');
      if (readout) readout.textContent = `${this.state.fontSize}px`;
    });

    document.querySelector('[data-font-inc]')?.addEventListener('click', () => {
      this.state.fontSize = Math.min(24, this.state.fontSize + 1);
      saveFontSize(this.state.fontSize);
      const readout = document.querySelector('[data-font-readout]');
      if (readout) readout.textContent = `${this.state.fontSize}px`;
    });

    document.querySelector('[data-toggle-theme]')?.addEventListener('click', () => {
      this.state.theme = this.state.theme === 'dark' ? 'light' : 'dark';
      saveTheme(this.state.theme);
      const btn = document.querySelector('[data-toggle-theme]');
      if (btn) btn.innerHTML = this.renderThemeIconHtml();
      this.viewer?.redrawChartTheme();
      this.voiceDesktop?.render();
      this.voiceMobile?.render();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-viewer-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn.dataset.viewerTab || 'resumen') as ViewerSectionTab;
        this.state.viewerTab = tab;
        this.syncViewerTabsUI();
        this.viewer?.setActiveTab(tab);
        document.getElementById('leaflet-scroll-container')?.scrollTo({ top: 0, behavior: 'smooth' });

        // Sync voice reader section jump gently
        const sectionMap: Record<ViewerSectionTab, string> = {
          resumen: '1',
          'como-tomar': '3',
          efectos: '4',
          avisos: '2',
        };
        this.voiceDesktop?.jumpToSectionId(sectionMap[tab]);
        this.voiceMobile?.jumpToSectionId(sectionMap[tab]);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn.dataset.panelTab || 'search') as PanelTab;
        const wasSame = this.state.panelTab === tab;
        this.state.panelTab = tab;
        if (!this.isLgViewport) {
          if (wasSame && this.state.sheetHeight !== 'min') {
            this.setSheetHeight('min');
          } else if (this.state.sheetHeight === 'min') {
            this.setSheetHeight('mid');
          }
        }
        this.syncTabsUI();
        this.syncAllPanels();
      });
    });

    // Auto-collapse mobile sheet to min when interacting/scrolling inside the leaflet viewer
    const leafletScroll = document.getElementById('leaflet-scroll-container');
    leafletScroll?.addEventListener('pointerdown', () => {
      if (!this.isLgViewport && this.state.loadedBundle && this.state.sheetHeight !== 'min') {
        this.setSheetHeight('min');
      }
    });
    leafletScroll?.addEventListener('scroll', () => {
      if (!this.isLgViewport && this.state.loadedBundle && this.state.sheetHeight !== 'min') {
        this.setSheetHeight('min');
      }
    });

    // Mobile sheet chevron & touch drag
    document.querySelector('[data-sheet-toggle]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const next: SheetHeight =
        this.state.sheetHeight === 'min'
          ? 'mid'
          : this.state.sheetHeight === 'mid'
            ? 'full'
            : 'min';
      this.setSheetHeight(next);
    });

    const handle = document.getElementById('sheet-drag-handle');
    const sheet = document.getElementById('mobile-bottom-sheet');
    if (handle && sheet) {
      let startY = 0;
      let startHeight = 0;
      let dragging = false;

      handle.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragging = true;
        startY = e.clientY;
        startHeight = sheet.getBoundingClientRect().height;
        sheet.style.transition = 'none';
        handle.setPointerCapture(e.pointerId);
      });

      handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const delta = startY - e.clientY;
        const maxH = window.innerHeight * 0.85;
        const clamped = Math.max(54, Math.min(maxH, startHeight + delta));
        sheet.style.height = `${clamped}px`;
      });

      const finishDrag = (e: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        sheet.style.transition = '';
        if (handle.hasPointerCapture(e.pointerId)) {
          handle.releasePointerCapture(e.pointerId);
        }
        const currentH = sheet.getBoundingClientRect().height;
        const ratio = currentH / window.innerHeight;
        if (ratio < 0.22) this.setSheetHeight('min');
        else if (ratio > 0.67) this.setSheetHeight('full');
        else this.setSheetHeight('mid');
      };

      handle.addEventListener('pointerup', finishDrag);
      handle.addEventListener('pointercancel', finishDrag);
    }
  }

  private bindGlobalListeners(): void {
    window.addEventListener('online', () => {
      this.state.connection = 'online';
      this.updateStatusLine();
      if (this.state.searchErrorOffline) {
        this.runSearch(this.state.searchQuery);
      }
    });

    window.addEventListener('offline', () => {
      this.state.connection = 'offline';
      this.updateStatusLine();
    });

    window.addEventListener('resize', () => {
      this.isLgViewport = window.matchMedia('(min-width: 1024px)').matches;
    });
  }

  private updateStatusLine(): void {
    const el = document.querySelector('[data-status-line]');
    if (el) el.textContent = this.getStatusLineText();
  }

  private syncViewerTabsUI(): void {
    document.querySelectorAll('[role="tablist"]').forEach((list) => {
      list.innerHTML = this.renderViewerTabsHtml();
    });
    document.querySelectorAll<HTMLButtonElement>('[data-viewer-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn.dataset.viewerTab || 'resumen') as ViewerSectionTab;
        this.state.viewerTab = tab;
        this.syncViewerTabsUI();
        this.viewer?.setActiveTab(tab);
        document.getElementById('leaflet-scroll-container')?.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  private syncTabsUI(): void {
    const desktopNav = document.querySelector('aside nav');
    if (desktopNav) desktopNav.innerHTML = this.renderTabButtonsHtml('desktop');
    const mobileNav = document.querySelector('nav[aria-label="Navegación móvil"]');
    if (mobileNav) mobileNav.innerHTML = this.renderTabButtonsHtml('mobile');

    const sheetTitle = document.querySelector('[data-sheet-title]');
    if (sheetTitle) sheetTitle.textContent = this.getSheetTitle();

    document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn.dataset.panelTab || 'search') as PanelTab;
        const wasSame = this.state.panelTab === tab;
        this.state.panelTab = tab;
        if (!this.isLgViewport) {
          if (wasSame && this.state.sheetHeight !== 'min') {
            this.setSheetHeight('min');
          } else if (this.state.sheetHeight === 'min') {
            this.setSheetHeight('mid');
          }
        }
        this.syncTabsUI();
        this.syncAllPanels();
      });
    });
  }

  private syncAllPanels(): void {
    const panelState = {
      tab: this.state.panelTab,
      query: this.state.searchQuery,
      filter: this.state.searchFilter,
      searching: this.state.searching,
      searchErrorOffline: this.state.searchErrorOffline,
      searchResults: this.state.searchResults,
      commonMeds: this.state.commonMeds,
      cabinet: getCabinetItems(),
      history: getHistoryItems(),
      selectedNregistro: this.state.selectedNregistro,
    };
    this.panelDesktop?.render(panelState);
    this.panelMobile?.render(panelState);
  }

  private async runSearch(query: string): Promise<void> {
    this.state.searching = true;
    this.state.searchErrorOffline = false;
    this.syncAllPanels();

    try {
      const res = await searchMedicines(query, this.state.searchFilter);
      this.state.searchResults = res.results;
      this.state.searching = false;
      this.state.searchErrorOffline = false;
      if (!res.offlineSource && navigator.onLine) {
        this.state.connection = 'online';
      } else if (res.offlineSource) {
        this.state.connection = 'offline';
      }
    } catch (err) {
      this.state.searching = false;
      this.state.searchResults = [];
      this.state.searchErrorOffline = err instanceof OfflineDataUnavailableError || !navigator.onLine;
      if (!navigator.onLine) this.state.connection = 'offline';
    }

    this.updateStatusLine();
    this.syncAllPanels();
  }

  private async loadMedicine(nregistro: string, silent = false): Promise<void> {
    this.state.selectedNregistro = nregistro;
    if (!silent) {
      this.viewer?.renderLoading();
      this.syncAllPanels();
    }

    try {
      const bundle = await loadMedicineDetailAndLeaflet(nregistro);
      this.state.loadedBundle = bundle;
      this.state.connection = bundle.offlineSource && !navigator.onLine ? 'offline' : navigator.onLine ? 'online' : 'offline';
      saveLastMed(nregistro);
      setQuickStarted(this.state.searchFilter);
      recordHistory(bundle.detail);
      document.title = `${formatShortMedName(bundle.detail.nombre)} — Prospecto`;

      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('med', nregistro);
      window.history.replaceState({}, '', nextUrl.toString());
    } catch {
      this.state.loadedBundle = null;
      document.title = DEFAULT_TITLE;
    }
  }

  private async selectAndLoadMedicine(nregistro: string): Promise<void> {
    if (!this.isLgViewport) {
      this.setSheetHeight('min');
    }
    await this.loadMedicine(nregistro, false);
    this.updateStatusLine();
    this.syncAllPanels();

    if (this.state.loadedBundle) {
      this.renderLoadedMedicine();
    } else {
      this.viewer?.renderOfflineError(() => this.openOfflineBackupView());
    }
  }

  private renderLoadedMedicine(): void {
    const bundle = this.state.loadedBundle;
    if (!bundle) return;
    const saved = isInCabinet(bundle.detail.nregistro);
    this.viewer?.setState(bundle, this.state.viewerTab, saved);
    this.voiceDesktop?.setMedicine(
      formatShortMedName(bundle.detail.nombre),
      bundle.parsed.speakableSections,
    );
    this.voiceMobile?.setMedicine(
      formatShortMedName(bundle.detail.nombre),
      bundle.parsed.speakableSections,
    );

    document.getElementById('desktop-voice-slot')?.classList.toggle(
      'hidden',
      bundle.parsed.speakableSections.length === 0,
    );
    document.getElementById('mobile-voice-slot')?.classList.toggle(
      'hidden',
      bundle.parsed.speakableSections.length === 0,
    );
  }

  private openOfflineBackupView(): void {
    const hasCabinet = getCabinetItems().length > 0;
    this.state.panelTab = hasCabinet ? 'cabinet' : 'frequent';
    if (!this.isLgViewport) {
      this.setSheetHeight('mid');
    }
    this.syncTabsUI();
    this.syncAllPanels();
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new ProspectoApp(appRoot);
}
