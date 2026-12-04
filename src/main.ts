import './index.css';
import { KofiManager } from './components/KofiManager.ts';
import { LeafletViewer } from './components/LeafletViewer.ts';
import { MedPanelContent } from './components/MedPanelContent.ts';
import { PWAInstallManager } from './components/PWAInstallManager.ts';
import { QuickStartModal } from './components/QuickStartModal.ts';
import { VoiceReaderBar } from './components/VoiceReaderBar.ts';
import {
  BASE_URL,
  escapeHtml,
  formatShortMedName,
  LOGO_URL,
  renderBackToSuiteLink,
  SEARCH_FILTERS,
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

const DEFAULT_TITLE = 'Prospecto by XivIoT — Prospectos oficiales de medicamentos';
const DEFAULT_DESCRIPTION =
  'Consulta los prospectos oficiales de medicamentos (CIMA AEMPS) en lectura clara con Prospecto by XivIoT: dosis, avisos, efectos y botiquín offline.';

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
      this.updatePrimarySelectorLabel();
      this.runSearch(this.state.searchQuery);
      this.syncTabsUI();
    });

    new KofiManager();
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
      this.updateDocumentSeo(null);
      this.viewer?.renderEmpty();
    }
  }

  private renderBootSpinner(): void {
    this.root.innerHTML = `
      <div class="flex h-[100dvh] w-full flex-col items-center justify-center bg-neutral-100 p-6 dark:bg-[#0f0f0f]">
        <div class="h-20 w-20 overflow-hidden rounded-3xl bg-black shadow-lg ring-1 ring-neutral-200 dark:ring-neutral-800">
          <img src="${LOGO_URL}" alt="Prospecto by XivIoT" title="Prospecto by XivIoT" class="mono-filter h-full w-full object-cover" />
        </div>
        <div class="mt-6 h-7 w-7 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-950 dark:border-neutral-700 dark:border-t-white" aria-label="Cargando Prospecto by XivIoT"></div>
      </div>
    `;
  }

  private mountShell(): void {
    const isDesktop = this.isLgViewport;
    const hasVoice = Boolean(this.state.loadedBundle);

    this.root.innerHTML = `
      <div class="flex h-[100dvh] w-full overflow-hidden bg-neutral-100 text-neutral-950 dark:bg-[#0f0f0f] dark:text-neutral-100">
        <!-- Panel lateral izquierdo fijo en escritorio -->
        <aside class="hidden h-full shrink-0 flex-col border-r border-neutral-200 bg-white/95 lg:flex lg:w-[410px] dark:border-neutral-800 dark:bg-[#171717]/95">
          <!-- Cabecera con marca y botón Volver a la Suite -->
          <div class="flex items-center justify-between gap-2 border-b border-neutral-200 px-4 py-3 pt-safe dark:border-neutral-800">
            <div class="flex min-w-0 items-center gap-2.5" title="Prospecto by XivIoT">
              <div class="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-black ring-1 ring-neutral-200 dark:ring-neutral-800">
                <img src="${LOGO_URL}" alt="Prospecto by XivIoT" class="mono-filter h-full w-full object-cover" />
              </div>
              <span class="min-w-0 truncate text-sm font-bold tracking-tight text-neutral-950 dark:text-neutral-100">Prospecto by XivIoT</span>
            </div>
            ${renderBackToSuiteLink(false)}
          </div>

          <!-- Cuerpo central con scroll interno fluido y discreto -->
          <div id="desktop-panel-scroll" class="native-scroll scale-text-scope flex-1 overflow-y-auto bg-neutral-50/70 p-3.5 dark:bg-[#0f0f0f]/40"></div>

          <!-- Reproductor de lectura en voz alta -->
          <div id="desktop-voice-slot" class="border-t border-neutral-200 px-3 py-2 dark:border-neutral-800 ${hasVoice ? '' : 'hidden'}"></div>

          <!-- Barra inferior fija de 3 pestañas -->
          <nav aria-label="Navegación principal" class="grid grid-cols-3 gap-1 border-t border-neutral-200 bg-white/95 p-1.5 dark:border-neutral-800 dark:bg-[#171717]/95">
            ${this.renderTabButtonsHtml('desktop')}
          </nav>
        </aside>

        <!-- Área principal derecha a pantalla completa -->
        <div class="relative flex h-full min-w-0 flex-1 flex-col bg-neutral-100 dark:bg-[#0f0f0f]">
          <!-- Controles flotantes centrados arriba -->
          <header class="pointer-events-none absolute inset-x-0 top-0 z-20 pt-safe">
            <div class="mx-auto max-w-4xl space-y-2 px-3 sm:px-5">
              <!-- Fila superior móvil: marca compacta + Volver a la Suite -->
              <div class="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl bg-white/92 px-2.5 py-1.5 shadow-md ring-1 ring-black/10 backdrop-blur-md lg:hidden dark:bg-[#171717]/92 dark:ring-white/15">
                <div class="flex min-w-0 items-center gap-2">
                  <div class="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-neutral-200 dark:ring-neutral-800">
                    <img src="${LOGO_URL}" alt="Prospecto by XivIoT" class="mono-filter h-full w-full object-cover" />
                  </div>
                  <span class="min-w-0 truncate text-xs font-bold tracking-tight text-neutral-950 dark:text-neutral-100">Prospecto by XivIoT</span>
                </div>
                ${renderBackToSuiteLink(true)}
              </div>

              <!-- Fila 1: selector compacto izquierda + acciones cuadradas derecha -->
              <div class="pointer-events-auto flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-open-quickstart
                  aria-label="Abrir buscador y filtro inicial"
                  class="flex min-h-[44px] min-w-0 max-w-[65%] items-center gap-2 rounded-xl bg-white/92 px-3.5 text-xs font-semibold text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] sm:max-w-md dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
                >
                  <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <span data-primary-selector-label class="truncate">${escapeHtml(this.getPrimarySelectorText())}</span>
                </button>

                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    data-font-dec
                    aria-label="Reducir tamaño de texto"
                    class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-xs font-bold text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] lg:hidden dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
                  >
                    A−
                  </button>
                  <button
                    type="button"
                    data-font-inc
                    aria-label="Aumentar tamaño de texto"
                    class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-xs font-bold text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] lg:hidden dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    data-toggle-theme
                    aria-label="Cambiar entre modo claro y oscuro"
                    class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
                  >
                    ${this.renderThemeIconHtml()}
                  </button>
                  <div id="pwa-install-slot"></div>
                </div>
              </div>

              <!-- Fila 2: selector segmentado rápido en una sola fila -->
              <div
                class="pointer-events-auto grid grid-cols-4 gap-1 rounded-2xl bg-white/92 p-1 shadow-md ring-1 ring-black/10 backdrop-blur-md dark:bg-[#171717]/92 dark:ring-white/15"
                role="tablist"
                aria-label="Secciones del prospecto"
              >
                ${this.renderViewerTabsHtml()}
              </div>

              <!-- Indicador discreto de estado Online / Offline -->
              <div class="flex items-center justify-between px-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                <span data-status-line>${this.getStatusLineText()}</span>
                <span class="font-mono-tabular hidden sm:inline" data-font-readout>${this.state.fontSize}px</span>
              </div>
            </div>
          </header>

          <!-- Contenedor desplazable del prospecto -->
          <main
            id="leaflet-scroll-container"
            class="native-scroll scale-text-scope h-full w-full overflow-y-auto px-3.5 pt-48 pb-40 sm:px-6 lg:px-8 lg:pt-36 lg:pb-20"
          ></main>

          <!-- Controles secundarios flotantes en la esquina inferior derecha (escritorio) -->
          <div class="hidden lg:flex absolute bottom-5 right-5 z-20 items-center gap-1.5">
            <button
              type="button"
              data-font-dec
              aria-label="Reducir tamaño de texto"
              class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-xs font-bold text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
            >
              A−
            </button>
            <button
              type="button"
              data-font-inc
              aria-label="Aumentar tamaño de texto"
              class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-xs font-bold text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
            >
              A+
            </button>
            <button
              type="button"
              data-scroll-top
              aria-label="Volver arriba"
              class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/92 text-neutral-950 shadow-md ring-1 ring-black/10 backdrop-blur-md transition duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-[#171717]/92 dark:text-neutral-100 dark:ring-white/15 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
            </button>
          </div>

          <!-- Minicontrol de voz en móvil sobre la hoja colapsada -->
          <div id="mobile-voice-slot" class="pointer-events-auto fixed inset-x-3 bottom-[calc(126px+env(safe-area-inset-bottom,0px))] z-20 lg:hidden ${hasVoice && this.state.sheetHeight === 'min' ? '' : 'hidden'}"></div>
        </div>

        <!-- Hoja inferior deslizable móvil (< lg) -->
        <section
          id="mobile-bottom-sheet"
          aria-label="Panel de búsqueda y botiquín"
          class="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom,0px))] z-30 flex flex-col rounded-t-3xl border-t border-neutral-200 bg-white/95 shadow-2xl backdrop-blur-xl lg:hidden dark:border-neutral-800 dark:bg-[#171717]/95"
          style="height: 80dvh; transform: ${this.getSheetTransformCss()}; transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1);"
        >
          <div
            id="sheet-drag-handle"
            class="flex shrink-0 cursor-grab touch-none flex-col items-center px-4 pt-2 pb-1.5 active:cursor-grabbing"
          >
            <div class="h-1.5 w-11 rounded-full bg-neutral-300 dark:bg-neutral-700"></div>
            <div class="mt-1.5 flex w-full items-center justify-between gap-2">
              <span class="text-xs font-semibold text-neutral-950 dark:text-neutral-100" data-sheet-title>${this.getSheetTitle()}</span>
              <div class="flex items-center gap-2">
                <span class="font-mono-tabular text-xs font-medium text-neutral-500 dark:text-neutral-400" data-sheet-meta>${this.getSheetMetaText()}</span>
                <button
                  type="button"
                  data-sheet-toggle
                  aria-label="Cambiar altura del panel"
                  class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 transition duration-150 hover:bg-neutral-100 active:scale-[0.98] dark:text-neutral-300 dark:hover:bg-[#1c1c1c]"
                >
                  <svg id="sheet-chevron" class="h-4 w-4 transition-transform duration-150 ${this.state.sheetHeight === 'min' ? 'rotate-180' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              </div>
            </div>
          </div>

          <div
            id="mobile-panel-scroll"
            class="native-scroll scale-text-scope flex-1 overflow-y-auto px-3 pt-1"
            style="padding-bottom: ${this.getMobileScrollPaddingBottom()};"
          ></div>
        </section>

        <!-- Barra inferior fija móvil (64px + safe-area) -->
        <nav
          aria-label="Navegación móvil"
          class="fixed inset-x-0 bottom-0 z-40 grid h-[calc(64px+env(safe-area-inset-bottom,0px))] pb-safe grid-cols-3 gap-1 border-t border-neutral-200 bg-white/95 px-1.5 pt-1 backdrop-blur-xl lg:hidden dark:border-neutral-800 dark:bg-[#171717]/95"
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
        this.updatePrimarySelectorLabel();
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
      return `<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
    }
    return `<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
  }

  private renderViewerTabsHtml(): string {
    return VIEWER_TABS.map((t) => {
      const active = this.state.viewerTab === t.id;
      return `
        <button
          type="button"
          role="tab"
          aria-selected="${active}"
          data-viewer-tab="${t.id}"
          class="flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl px-2 text-xs font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:focus-visible:ring-white ${
            active
              ? 'bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
              : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-[#1c1c1c] dark:hover:text-neutral-100'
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
        icon: '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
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
          class="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-semibold leading-none transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:focus-visible:ring-white ${
            active
              ? 'bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
              : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950 dark:text-neutral-400 dark:hover:bg-[#1c1c1c] dark:hover:text-neutral-100'
          }"
        >
          ${t.icon}
          <span class="truncate">${t.label}</span>
        </button>
      `;
      })
      .join('');
  }

  private getPrimarySelectorText(): string {
    if (this.state.loadedBundle) {
      return formatShortMedName(this.state.loadedBundle.detail.nombre);
    }
    const filterObj = SEARCH_FILTERS.find((f) => f.id === this.state.searchFilter);
    return filterObj ? `Filtro: ${filterObj.label}` : 'Buscar medicamento';
  }

  private updatePrimarySelectorLabel(): void {
    const el = document.querySelector('[data-primary-selector-label]');
    if (el) el.textContent = this.getPrimarySelectorText();
  }

  private getStatusLineText(): string {
    if (this.state.connection === 'offline' || this.state.loadedBundle?.offlineSource) {
      return 'Offline · Prospecto by XivIoT';
    }
    return 'Online · Prospecto by XivIoT';
  }

  private getSheetTitle(): string {
    if (this.state.panelTab === 'frequent') return 'Frecuentes';
    if (this.state.panelTab === 'cabinet') return 'Botiquín';
    return 'Buscar';
  }

  private getSheetMetaText(): string {
    if (this.state.panelTab === 'frequent') {
      return `${this.state.commonMeds.length}`;
    }
    if (this.state.panelTab === 'cabinet') {
      return `${getCabinetItems().length}`;
    }
    return this.state.searching ? '…' : `${this.state.searchResults.length}`;
  }

  private getSheetTransformCss(): string {
    if (this.state.sheetHeight === 'min') return 'translateY(calc(80dvh - 56px))';
    if (this.state.sheetHeight === 'full') return 'translateY(0px)';
    return 'translateY(32dvh)';
  }

  private getMobileScrollPaddingBottom(): string {
    if (this.state.sheetHeight === 'mid') return 'calc(32dvh + 1.5rem)';
    return '1.25rem';
  }

  private setSheetHeight(height: SheetHeight): void {
    this.state.sheetHeight = height;
    const sheet = document.getElementById('mobile-bottom-sheet');
    const chevron = document.getElementById('sheet-chevron');
    const scrollEl = document.getElementById('mobile-panel-scroll');
    const mobileVoice = document.getElementById('mobile-voice-slot');

    if (sheet) {
      sheet.style.transform = this.getSheetTransformCss();
    }
    if (scrollEl) {
      scrollEl.style.paddingBottom = this.getMobileScrollPaddingBottom();
    }
    if (chevron) {
      chevron.classList.toggle('rotate-180', height === 'min');
    }
    if (mobileVoice) {
      const hasVoice = Boolean(this.state.loadedBundle && this.state.loadedBundle.parsed.speakableSections.length > 0);
      mobileVoice.classList.toggle('hidden', !hasVoice || height !== 'min');
    }
  }

  private bindShellEvents(): void {
    document.querySelectorAll('[data-open-quickstart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.quickStartModal.open(this.state.searchFilter);
      });
    });

    document.querySelectorAll('[data-font-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.fontSize = Math.max(14, this.state.fontSize - 1);
        saveFontSize(this.state.fontSize);
        const readout = document.querySelector('[data-font-readout]');
        if (readout) readout.textContent = `${this.state.fontSize}px`;
      });
    });

    document.querySelectorAll('[data-font-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.fontSize = Math.min(24, this.state.fontSize + 1);
        saveFontSize(this.state.fontSize);
        const readout = document.querySelector('[data-font-readout]');
        if (readout) readout.textContent = `${this.state.fontSize}px`;
      });
    });

    document.querySelectorAll('[data-scroll-top]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('leaflet-scroll-container')?.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.querySelectorAll('[data-toggle-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.theme = this.state.theme === 'dark' ? 'light' : 'dark';
        saveTheme(this.state.theme);
        btn.innerHTML = this.renderThemeIconHtml();
        this.viewer?.redrawChartTheme();
        this.voiceDesktop?.render();
        this.voiceMobile?.render();
      });
    });

    this.bindViewerTabButtons();
    this.bindPanelTabButtons();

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

    // Mobile sheet chevron & touch drag using translateY transform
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
      let startTranslate = 0;
      let dragging = false;

      const getCurrentTranslateY = (): number => {
        const computed = window.getComputedStyle(sheet).transform;
        if (computed && computed !== 'none') {
          const matrix = new DOMMatrixReadOnly(computed);
          return matrix.m42;
        }
        return 0;
      };

      handle.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragging = true;
        startY = e.clientY;
        startTranslate = getCurrentTranslateY();
        sheet.style.transition = 'none';
        handle.setPointerCapture(e.pointerId);
      });

      handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const delta = e.clientY - startY;
        const maxTranslate = Math.max(80, sheet.getBoundingClientRect().height - 56);
        const clamped = Math.max(0, Math.min(maxTranslate, startTranslate + delta));
        sheet.style.transform = `translateY(${clamped}px)`;
      });

      const finishDrag = (e: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        sheet.style.transition = 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1)';
        if (handle.hasPointerCapture(e.pointerId)) {
          handle.releasePointerCapture(e.pointerId);
        }
        const currentTranslate = getCurrentTranslateY();
        const sheetH = sheet.getBoundingClientRect().height || window.innerHeight * 0.8;
        const ratio = currentTranslate / sheetH;
        if (ratio < 0.22) this.setSheetHeight('full');
        else if (ratio > 0.65) this.setSheetHeight('min');
        else this.setSheetHeight('mid');
      };

      handle.addEventListener('pointerup', finishDrag);
      handle.addEventListener('pointercancel', finishDrag);
    }
  }

  private bindViewerTabButtons(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-viewer-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn.dataset.viewerTab || 'resumen') as ViewerSectionTab;
        this.state.viewerTab = tab;
        this.syncViewerTabsUI();
        this.viewer?.setActiveTab(tab);
        document.getElementById('leaflet-scroll-container')?.scrollTo({ top: 0, behavior: 'smooth' });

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
  }

  private bindPanelTabButtons(): void {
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
    this.bindViewerTabButtons();
  }

  private syncTabsUI(): void {
    const desktopNav = document.querySelector('aside nav');
    if (desktopNav) desktopNav.innerHTML = this.renderTabButtonsHtml('desktop');
    const mobileNav = document.querySelector('nav[aria-label="Navegación móvil"]');
    if (mobileNav) mobileNav.innerHTML = this.renderTabButtonsHtml('mobile');

    const sheetTitle = document.querySelector('[data-sheet-title]');
    if (sheetTitle) sheetTitle.textContent = this.getSheetTitle();
    const sheetMeta = document.querySelector('[data-sheet-meta]');
    if (sheetMeta) sheetMeta.textContent = this.getSheetMetaText();

    this.bindPanelTabButtons();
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

    const sheetMeta = document.querySelector('[data-sheet-meta]');
    if (sheetMeta) sheetMeta.textContent = this.getSheetMetaText();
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

  private updateDocumentSeo(bundle?: LoadedMedicineBundle | null): void {
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.content = content;
    };

    const baseCanonical = window.location.origin + window.location.pathname;
    let title = DEFAULT_TITLE;
    let description = DEFAULT_DESCRIPTION;
    let canonical = baseCanonical;

    if (bundle) {
      const shortName = formatShortMedName(bundle.detail.nombre);
      const pactivos = bundle.detail.pactivos ? ` (${bundle.detail.pactivos})` : '';
      title = `${shortName} — Prospecto by XivIoT`;
      description = `Prospecto oficial de ${shortName}${pactivos} en Prospecto by XivIoT: para qué sirve, cómo tomarlo, precauciones y efectos adversos.`;
      if (description.length > 160) {
        description = `${description.slice(0, 157)}…`;
      }
      const urlObj = new URL(baseCanonical);
      urlObj.searchParams.set('med', bundle.detail.nregistro);
      canonical = urlObj.toString();
    }

    document.title = title;
    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:url"]', canonical);
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', description);

    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.href = canonical;

    const existingDynamicLd = document.getElementById('dynamic-med-ld');
    if (bundle) {
      const shortName = formatShortMedName(bundle.detail.nombre);
      const ldScript = existingDynamicLd || document.createElement('script');
      ldScript.id = 'dynamic-med-ld';
      ldScript.setAttribute('type', 'application/ld+json');
      ldScript.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Drug',
        name: shortName,
        activeIngredient: bundle.detail.pactivos || undefined,
        manufacturer: bundle.detail.labtitular
          ? { '@type': 'Organization', name: bundle.detail.labtitular }
          : undefined,
        administrationRoute: (bundle.detail.viasAdministracion || [])
          .map((v) => v.nombre)
          .filter(Boolean)
          .join(', ') || undefined,
        prescriptionStatus: bundle.detail.receta ? 'PrescriptionOnly' : 'OTC',
        description,
        url: canonical,
        isPartOf: {
          '@type': 'WebApplication',
          name: 'Prospecto by XivIoT',
        },
      });
      if (!existingDynamicLd) {
        document.head.appendChild(ldScript);
      }
    } else if (existingDynamicLd) {
      existingDynamicLd.remove();
    }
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

      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('med', nregistro);
      window.history.replaceState({}, '', nextUrl.toString());
      this.updateDocumentSeo(bundle);
    } catch {
      this.state.loadedBundle = null;
      this.updateDocumentSeo(null);
    }
  }

  private async selectAndLoadMedicine(nregistro: string): Promise<void> {
    if (!this.isLgViewport) {
      this.setSheetHeight('min');
    }
    await this.loadMedicine(nregistro, false);
    this.updateStatusLine();
    this.updatePrimarySelectorLabel();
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
    this.updatePrimarySelectorLabel();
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

    const hasSpeakable = bundle.parsed.speakableSections.length > 0;
    document.getElementById('desktop-voice-slot')?.classList.toggle('hidden', !hasSpeakable);
    document
      .getElementById('mobile-voice-slot')
      ?.classList.toggle('hidden', !hasSpeakable || this.state.sheetHeight !== 'min');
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
