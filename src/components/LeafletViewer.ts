import {
  escapeHtml,
  formatShortMedName,
  getMedMonogram,
  KOFI_CUP_SVG,
  KOFI_DONATION_URL,
  QUICK_CABINET_TAGS,
} from '../constants.ts';
import type { LoadedMedicineBundle, SavedCabinetItem, ViewerSectionTab } from '../types.ts';
import { CanvasFrequencyChart } from './CanvasFrequencyChart.ts';

export interface LeafletViewerCallbacks {
  onSaveCabinet: (tag: string) => void;
  onRemoveCabinet: (nregistro: string) => void;
  onRetryOnline: () => void;
  onOpenOfflineBackup: () => void;
}

export class LeafletViewer {
  private container: HTMLElement;
  private callbacks: LeafletViewerCallbacks;
  private chartInstance: CanvasFrequencyChart | null = null;
  private currentBundle: LoadedMedicineBundle | null = null;
  private activeTab: ViewerSectionTab = 'resumen';
  private savedItem: SavedCabinetItem | undefined = undefined;
  private showTagEditor = false;
  private doseIntervalHours = 8;
  private doseStartTime = '';

  constructor(container: HTMLElement, callbacks: LeafletViewerCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    const now = new Date();
    this.doseStartTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  public redrawChartTheme(): void {
    this.chartInstance?.redrawTheme();
  }

  public renderLoading(): void {
    this.chartInstance?.destroy();
    this.chartInstance = null;
    this.container.innerHTML = `
      <div class="mx-auto max-w-3xl space-y-4 py-8">
        <div class="h-8 w-3/4 animate-pulse rounded-xl bg-neutral-200 dark:bg-[#1c1c1c]"></div>
        <div class="h-4 w-1/2 animate-pulse rounded-lg bg-neutral-200 dark:bg-[#1c1c1c]"></div>
        <div class="h-36 w-full animate-pulse rounded-3xl bg-neutral-200/80 dark:bg-[#171717]"></div>
        <div class="h-48 w-full animate-pulse rounded-3xl bg-neutral-200/80 dark:bg-[#171717]"></div>
      </div>
    `;
  }

  private renderFooterHtml(): string {
    return `
      <footer class="mt-6 flex flex-col items-center gap-3 border-t border-neutral-200 px-2 pt-5 pb-2 text-center text-xs leading-relaxed text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
        <p>
          <strong>Prospecto by XivIoT</strong> · Información procedente de los prospectos oficiales publicados por la AEMPS (CIMA). Este contenido es meramente informativo y no sustituye en ningún caso el criterio de tu médico o farmacéutico.
        </p>
        <a
          href="${KOFI_DONATION_URL}"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Apoyar a Prospecto by XivIoT con una donación en Ko-fi"
          class="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white/95 px-4 text-xs font-semibold text-neutral-950 shadow-sm transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#171717]/95 dark:text-neutral-100 dark:hover:bg-[#1c1c1c] dark:focus-visible:ring-white"
        >
          ${KOFI_CUP_SVG}
          <span>Donación</span>
        </a>
      </footer>
    `;
  }

  public renderOfflineError(onShowOffline: () => void): void {
    this.chartInstance?.destroy();
    this.chartInstance = null;
    this.container.innerHTML = `
      <div class="mx-auto max-w-xl py-10">
        <div class="rounded-3xl border border-neutral-200 bg-white/95 p-6 text-center shadow-sm dark:border-neutral-800 dark:bg-[#171717]/95">
          <h2 class="text-lg font-bold text-neutral-950 dark:text-neutral-100">Sin conexión en este momento</h2>
          <p class="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
            No se ha podido descargar este prospecto y no estaba guardado en tu dispositivo. Puedes reintentar la conexión o abrir tu botiquín y respaldo local.
          </p>
          <div class="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" data-viewer-retry class="flex min-h-[44px] items-center justify-center rounded-xl bg-neutral-900 px-5 text-sm font-semibold text-white transition duration-150 hover:bg-neutral-800 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200">
              Reintentar Online
            </button>
            <button type="button" data-viewer-offline class="flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 px-5 text-sm font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100 dark:hover:bg-neutral-800">
              Ver botiquín y respaldo Offline
            </button>
          </div>
        </div>
        ${this.renderFooterHtml()}
      </div>
    `;
    this.container.querySelector('[data-viewer-retry]')?.addEventListener('click', () => this.callbacks.onRetryOnline());
    this.container.querySelector('[data-viewer-offline]')?.addEventListener('click', () => onShowOffline());
  }

  public renderEmpty(): void {
    this.chartInstance?.destroy();
    this.chartInstance = null;
    this.currentBundle = null;
    this.container.innerHTML = `
      <div class="mx-auto flex max-w-2xl flex-col items-center justify-center py-10 text-center sm:py-16">
        <div class="rounded-3xl border border-neutral-200 bg-white/95 p-6 sm:p-8 dark:border-neutral-800 dark:bg-[#171717]/95">
          <p class="text-xs font-semibold uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
            Prospecto by XivIoT
          </p>
          <h1 class="mt-1.5 text-xl font-bold tracking-tight text-neutral-950 sm:text-2xl dark:text-neutral-100" style="text-wrap: balance;">
            Prospectos oficiales en lectura clara
          </h1>
          <p class="mt-2.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
            Busca cualquier medicamento autorizado por nombre, principio activo o Código Nacional de 6 dígitos para entender para qué sirve, cómo tomarlo, sus advertencias y la frecuencia de sus efectos adversos.
          </p>
          <div class="mt-5 grid gap-2 text-left text-xs text-neutral-600 sm:grid-cols-3 dark:text-neutral-300">
            <div class="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="font-semibold text-neutral-950 dark:text-white">Resumen claro</div>
              <div class="mt-0.5">Qué es, dosis y avisos clave de un vistazo.</div>
            </div>
            <div class="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="font-semibold text-neutral-950 dark:text-white">Lectura en voz alta</div>
              <div class="mt-0.5">Escucha cada apartado y calcula tu próxima toma.</div>
            </div>
            <div class="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="font-semibold text-neutral-950 dark:text-white">Botiquín Offline</div>
              <div class="mt-0.5">Guarda tus medicamentos habituales con etiquetas.</div>
            </div>
          </div>
        </div>
        ${this.renderFooterHtml()}
      </div>
    `;
  }

  public setState(bundle: LoadedMedicineBundle, activeTab: ViewerSectionTab, savedItem?: SavedCabinetItem): void {
    const medChanged = this.currentBundle?.detail.nregistro !== bundle.detail.nregistro;
    this.currentBundle = bundle;
    this.activeTab = activeTab;
    this.savedItem = savedItem;
    if (medChanged) this.showTagEditor = false;
    this.renderCurrent();
  }

  public updateSavedState(savedItem?: SavedCabinetItem): void {
    this.savedItem = savedItem;
    this.showTagEditor = false;
    if (this.currentBundle) {
      this.renderCurrent();
    }
  }

  public setActiveTab(tab: ViewerSectionTab): void {
    this.activeTab = tab;
    if (this.currentBundle) {
      this.renderCurrent();
    }
  }

  private renderCurrent(): void {
    if (!this.currentBundle) return;
    this.chartInstance?.destroy();
    this.chartInstance = null;

    const { detail, parsed } = this.currentBundle;
    const formaNombre = detail.formaFarmaceuticaSimplificada?.nombre || detail.formaFarmaceutica?.nombre || '';
    const mono = getMedMonogram(detail.nombre, formaNombre);

    const cnList = (detail.presentaciones || []).map((p) => p.cn).filter(Boolean);
    const primaryCn = cnList[0] || '—';
    const vias = (detail.viasAdministracion || []).map((v) => v.nombre).join(', ') || 'No especificada';
    const lab = detail.labtitular || detail.labcomercializador || 'No especificado';
    const estadoText = detail.comerc ? 'Comercializado' : 'No comercializado';

    const deepUrl = new URL(window.location.href);
    deepUrl.searchParams.set('med', detail.nregistro);
    const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
      `Prospecto by XivIoT — ${formatShortMedName(detail.nombre)}: ${deepUrl.toString()}`,
    )}`;

    const alertsHtml = this.buildAlertCards(detail, parsed.photosensitivity);
    const bodySectionHtml = this.buildSectionTabContent();

    this.container.innerHTML = `
      <article class="mx-auto max-w-3xl space-y-5 pb-8">
        <!-- Cabecera del medicamento -->
        <header class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          <div class="flex items-start gap-4">
            <div class="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border ${mono.bgClass} ${mono.borderClass}">
              <span class="text-base font-bold tracking-tight ${mono.textClass}">${escapeHtml(mono.initials)}</span>
              <span class="text-[10px] font-medium leading-none opacity-80 ${mono.textClass}">${escapeHtml(mono.formShort)}</span>
            </div>
            <div class="min-w-0 flex-1">
              <h1 class="text-xl font-bold leading-snug text-neutral-950 sm:text-2xl dark:text-neutral-100" style="text-wrap: balance;">
                ${escapeHtml(formatShortMedName(detail.nombre))}
              </h1>
              <p class="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                ${escapeHtml(detail.pactivos || 'Principio activo no especificado')} · ${escapeHtml(lab)}
              </p>
              <p class="mt-1 font-mono-tabular text-xs text-neutral-500 dark:text-neutral-400">
                CN ${escapeHtml(primaryCn)} · Reg. ${escapeHtml(detail.nregistro)}
              </p>
            </div>
          </div>

          <!-- Acciones del paciente -->
          <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            <button
              type="button"
              data-toggle-save
              class="flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:focus-visible:ring-white ${
                this.savedItem
                  ? 'border-neutral-900 bg-neutral-100 text-neutral-950 hover:bg-neutral-200 dark:border-white dark:bg-[#1c1c1c] dark:text-white dark:hover:bg-neutral-800'
                  : 'border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
              }"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              <span>${this.savedItem ? `En botiquín (<span class="mono-filter inline-block">${escapeHtml(this.savedItem.tag)}</span>)` : 'Guardar en botiquín'}</span>
            </button>

            <a
              href="${whatsappHref}"
              target="_blank"
              rel="noopener noreferrer"
              class="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:ring-white"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              data-copy-link
              class="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:ring-white"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span data-copy-label>Copiar enlace</span>
            </button>
          </div>

          ${
            this.showTagEditor
              ? `
            <div class="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="text-xs font-medium text-neutral-600 dark:text-neutral-300">Elige una etiqueta para tu botiquín</div>
              <div class="mt-2 flex flex-wrap gap-2">
                ${QUICK_CABINET_TAGS.map(
                  (tag) => `
                  <button type="button" data-quick-tag="${escapeHtml(tag)}" class="flex min-h-[44px] items-center rounded-xl border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-950 transition duration-150 hover:bg-neutral-100 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#0f0f0f] dark:text-neutral-100 dark:hover:bg-neutral-800">
                    <span class="mono-filter inline-block">${escapeHtml(tag)}</span>
                  </button>
                `,
                ).join('')}
              </div>
              <form data-custom-tag-form class="mt-2.5 flex gap-2">
                <input
                  type="text"
                  maxlength="24"
                  value="${escapeHtml(this.savedItem?.tag || '')}"
                  placeholder="Etiqueta personalizada"
                  class="min-h-[44px] min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3 text-xs text-neutral-950 placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 dark:border-neutral-800 dark:bg-[#0f0f0f] dark:text-neutral-100 dark:focus-visible:ring-white"
                />
                <button type="submit" class="min-h-[44px] shrink-0 rounded-xl bg-neutral-900 px-3.5 text-xs font-semibold text-white transition duration-150 hover:bg-neutral-800 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200">
                  Guardar
                </button>
                ${
                  this.savedItem
                    ? `<button type="button" data-remove-saved class="min-h-[44px] shrink-0 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 active:scale-[0.98] dark:border-neutral-700 dark:bg-[#0f0f0f] dark:text-neutral-200 dark:hover:bg-neutral-800">Quitar</button>`
                    : ''
                }
              </form>
            </div>
          `
              : ''
          }
        </header>

        <!-- Tarjetas de alerta rápida -->
        ${alertsHtml}

        <!-- Contenido de la vista activa -->
        ${bodySectionHtml}

        <!-- Tabla de ficha técnica resumida -->
        <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          <h2 class="text-base font-bold text-neutral-950 dark:text-neutral-100">Ficha técnica resumida</h2>
          <dl class="mt-3 divide-y divide-neutral-100 text-sm dark:divide-neutral-800">
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-neutral-500 dark:text-neutral-400">Código Nacional</dt>
              <dd class="font-mono-tabular text-neutral-950 sm:col-span-2 dark:text-neutral-100">${escapeHtml(cnList.slice(0, 4).join(', ') || '—')}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-neutral-500 dark:text-neutral-400">N.º de Registro</dt>
              <dd class="font-mono-tabular text-neutral-950 sm:col-span-2 dark:text-neutral-100">${escapeHtml(detail.nregistro)}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-neutral-500 dark:text-neutral-400">Laboratorio</dt>
              <dd class="text-neutral-950 sm:col-span-2 dark:text-neutral-100">${escapeHtml(lab)}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-neutral-500 dark:text-neutral-400">Principios activos</dt>
              <dd class="text-neutral-950 sm:col-span-2 dark:text-neutral-100">${escapeHtml(detail.pactivos || '—')}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-neutral-500 dark:text-neutral-400">Vía de administración</dt>
              <dd class="text-neutral-950 sm:col-span-2 dark:text-neutral-100">${escapeHtml(vias)}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-neutral-500 dark:text-neutral-400">Estado</dt>
              <dd class="text-neutral-950 sm:col-span-2 dark:text-neutral-100">${escapeHtml(estadoText)}</dd>
            </div>
          </dl>
        </section>

        <!-- Pie de página y apoyo al proyecto -->
        ${this.renderFooterHtml()}
      </article>
    `;

    this.bindViewerEvents(deepUrl.toString());
  }

  private buildAlertCards(detail: LoadedMedicineBundle['detail'], photosens: boolean): string {
    const cards: { title: string; desc: string; important: boolean; icon: string }[] = [];

    cards.push({
      title: detail.receta ? 'Requiere receta médica' : 'Sin receta médica',
      desc: detail.cpresc || (detail.receta ? 'Dispensación bajo prescripción.' : 'Medicamento no sujeto a prescripción.'),
      important: Boolean(detail.receta),
      icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    });

    if (detail.conduc) {
      cards.push({
        title: 'Afecta a la conducción',
        desc: 'Puede alterar la capacidad para conducir o manejar maquinaria.',
        important: true,
        icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
      });
    }

    if (photosens) {
      cards.push({
        title: 'Fotosensibilidad',
        desc: 'Precaución ante exposición solar directa o radiación UV.',
        important: true,
        icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/></svg>',
      });
    }

    if (detail.triangulo) {
      cards.push({
        title: 'Seguimiento adicional (▼)',
        desc: 'Medicamento sujeto a seguimiento adicional de seguridad.',
        important: true,
        icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      });
    }

    if (detail.psum) {
      cards.push({
        title: 'Problemas de suministro',
        desc: 'Aviso de suministro registrado. Consulta con tu farmacia.',
        important: true,
        icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
      });
    }

    if (detail.generico) {
      cards.push({
        title: 'Medicamento genérico (EFG)',
        desc: 'Equivalente farmacéutico genérico con igual principio activo.',
        important: false,
        icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
      });
    }

    if (detail.materialesInf) {
      cards.push({
        title: 'Materiales informativos',
        desc: 'Cuenta con guías informativas adicionales de seguridad.',
        important: false,
        icon: '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
      });
    }

    return `
      <section aria-label="Alertas rápidas" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        ${cards
          .map(
            (c) => `
          <div class="rounded-2xl border p-3.5 ${
            c.important
              ? 'border-neutral-300 bg-white/95 dark:border-neutral-700 dark:bg-[#171717]/95'
              : 'border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-[#1c1c1c]'
          }">
            <div class="flex items-center gap-2 text-xs font-bold text-neutral-950 dark:text-neutral-100">
              ${c.icon}
              <span>${escapeHtml(c.title)}</span>
            </div>
            <div class="mt-1 text-xs text-neutral-600 dark:text-neutral-400">${escapeHtml(c.desc)}</div>
          </div>
        `,
          )
          .join('')}
      </section>
    `;
  }

  private buildSectionTabContent(): string {
    if (!this.currentBundle) return '';
    const { parsed, sections } = this.currentBundle;

    const getSecHtml = (id: string, fallbackHeading: string) => {
      const html = parsed.cleanedSections[id];
      const secObj = sections.find((s) => String(s.seccion) === id);
      const heading = secObj?.titulo || fallbackHeading;
      if (!html) {
        return `<p class="text-sm text-neutral-500 dark:text-neutral-400">Esta sección no está disponible en formato segmentado para este medicamento.</p>`;
      }
      return `
        <h2 class="mb-3 text-lg font-bold text-neutral-950 dark:text-neutral-100" style="text-wrap: balance;">${escapeHtml(heading)}</h2>
        <div class="leaflet-prose text-neutral-800 dark:text-neutral-200">${html}</div>
      `;
    };

    if (this.activeTab === 'resumen') {
      const orderedSections = [...sections]
        .filter((s) => Boolean(parsed.cleanedSections[String(s.seccion)]))
        .sort((a, b) => Number(a.seccion) - Number(b.seccion));

      const fullLeafletHtml =
        orderedSections.length > 0
          ? orderedSections
              .map((sec, idx) => {
                const secId = String(sec.seccion);
                const html = parsed.cleanedSections[secId];
                const title = sec.titulo || `Sección ${secId}`;
                return `
                  <div class="${idx > 0 ? 'border-t border-neutral-200 pt-6 dark:border-neutral-800' : ''}">
                    <h3 class="mb-3 text-lg font-bold text-neutral-950 dark:text-neutral-100" style="text-wrap: balance;">${escapeHtml(title)}</h3>
                    <div class="leaflet-prose text-neutral-800 dark:text-neutral-200">${html}</div>
                  </div>
                `;
              })
              .join('')
          : `<p class="text-sm text-neutral-500 dark:text-neutral-400">El texto completo del prospecto no está disponible en formato segmentado para este medicamento.</p>`;

      return `
        <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          <h2 class="text-base font-bold text-neutral-950 dark:text-neutral-100">En resumen</h2>
          <div class="mt-4 grid gap-3">
            <div class="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="text-xs font-bold text-neutral-950 dark:text-white">Qué es y para qué sirve</div>
              <p class="mt-1 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">${escapeHtml(parsed.summaryWhat || 'Consulta el prospecto completo debajo.')}</p>
            </div>
            <div class="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="text-xs font-bold text-neutral-950 dark:text-white">Cómo tomarlo</div>
              <p class="mt-1 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">${escapeHtml(parsed.summaryHow || 'Sigue exactamente la pauta indicada por tu médico o en el prospecto completo.')}</p>
            </div>
            <div class="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-[#1c1c1c]">
              <div class="text-xs font-bold text-neutral-950 dark:text-white">Avisos clave</div>
              ${
                parsed.summaryWarnings.length > 0
                  ? `<ul class="mt-1.5 space-y-1 text-sm text-neutral-700 dark:text-neutral-300">${parsed.summaryWarnings
                      .map((w) => `<li>• ${escapeHtml(w)}</li>`)
                      .join('')}</ul>`
                  : `<p class="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Revisa las advertencias en el prospecto completo antes de iniciar el tratamiento.</p>`
              }
            </div>
          </div>
        </section>

        <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          <div class="mb-5 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <h2 class="text-lg font-bold text-neutral-950 dark:text-neutral-100">Prospecto completo</h2>
            <p class="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">Texto oficial íntegro de la AEMPS</p>
          </div>
          <div class="space-y-6">
            ${fullLeafletHtml}
          </div>
        </section>
      `;
    }

    if (this.activeTab === 'como-tomar') {
      const nextDoses = this.calculateNextDoses(this.doseStartTime, this.doseIntervalHours);
      return `
        <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-base font-bold text-neutral-950 dark:text-neutral-100">Recordatorio visual de próxima toma</h2>
            <span class="text-xs text-neutral-500 dark:text-neutral-400">Calcula tu pauta horaria</span>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            ${[4, 6, 8, 12, 24]
              .map(
                (h) => `
              <button
                type="button"
                data-dose-interval="${h}"
                class="font-mono-tabular flex min-h-[44px] items-center justify-center rounded-xl border px-3 py-1.5 text-xs font-semibold transition duration-150 active:scale-[0.98] ${
                  this.doseIntervalHours === h
                    ? 'border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-200 dark:hover:bg-neutral-800'
                }"
              >
                Cada ${h} h
              </button>
            `,
              )
              .join('')}
            <label class="ml-auto flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
              <span>Primera toma</span>
              <input
                type="time"
                data-dose-time
                value="${escapeHtml(this.doseStartTime)}"
                class="font-mono-tabular min-h-[44px] rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 text-xs text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 dark:border-neutral-800 dark:bg-[#0f0f0f] dark:text-neutral-100 dark:focus-visible:ring-white"
              />
            </label>
          </div>
          <div class="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm dark:border-neutral-800 dark:bg-[#1c1c1c]">
            <span class="text-neutral-600 dark:text-neutral-300">Próxima toma: </span>
            <strong class="font-mono-tabular text-neutral-950 dark:text-white">${nextDoses[0]}</strong>
            <span class="text-neutral-500 dark:text-neutral-400"> · Siguientes: </span>
            <span class="font-mono-tabular text-neutral-800 dark:text-neutral-200">${nextDoses.slice(1).join(', ')}</span>
          </div>
        </section>

        <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          ${getSecHtml('3', '3. Cómo tomar o usar este medicamento')}
        </section>
      `;
    }

    if (this.activeTab === 'efectos') {
      return `
        <div data-freq-chart-slot></div>
        <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
          ${getSecHtml('4', '4. Posibles efectos adversos')}
        </section>
      `;
    }

    return `
      <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
        ${getSecHtml('2', '2. Qué necesita saber antes de empezar a tomar este medicamento')}
      </section>
      <section class="rounded-3xl border border-neutral-200 bg-white/95 p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95">
        ${getSecHtml('6', '6. Contenido del envase e información adicional')}
      </section>
    `;
  }

  private calculateNextDoses(startTime: string, intervalHours: number): string[] {
    const [hhStr, mmStr] = startTime.split(':');
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    const baseMin = (Number.isFinite(hh) ? hh : 8) * 60 + (Number.isFinite(mm) ? mm : 0);

    return [1, 2, 3].map((step) => {
      const total = (baseMin + step * intervalHours * 60) % (24 * 60);
      const outH = Math.floor(total / 60);
      const outM = total % 60;
      return `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
    });
  }

  private bindViewerEvents(deepLink: string): void {
    this.container.querySelector('[data-toggle-save]')?.addEventListener('click', () => {
      this.showTagEditor = !this.showTagEditor;
      this.renderCurrent();
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-quick-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.dataset.quickTag || '🏠 Casa';
        this.callbacks.onSaveCabinet(tag);
      });
    });

    this.container.querySelector('[data-custom-tag-form]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = this.container.querySelector('[data-custom-tag-form] input') as HTMLInputElement | null;
      this.callbacks.onSaveCabinet(input?.value.trim() || '🏠 Casa');
    });

    this.container.querySelector('[data-remove-saved]')?.addEventListener('click', () => {
      if (this.currentBundle) {
        this.callbacks.onRemoveCabinet(this.currentBundle.detail.nregistro);
      }
    });

    this.container.querySelector('[data-copy-link]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(deepLink);
        const label = this.container.querySelector('[data-copy-label]');
        if (label) {
          label.textContent = 'Enlace copiado';
          window.setTimeout(() => {
            if (label) label.textContent = 'Copiar enlace';
          }, 2000);
        }
      } catch {
        // ignore clipboard denial
      }
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-dose-interval]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hrs = Number(btn.dataset.doseInterval);
        if (hrs > 0) {
          this.doseIntervalHours = hrs;
          this.renderCurrent();
        }
      });
    });

    const timeInput = this.container.querySelector('[data-dose-time]') as HTMLInputElement | null;
    timeInput?.addEventListener('change', () => {
      if (timeInput.value) {
        this.doseStartTime = timeInput.value;
        this.renderCurrent();
      }
    });

    const chartSlot = this.container.querySelector('[data-freq-chart-slot]') as HTMLElement | null;
    if (chartSlot && this.currentBundle) {
      this.chartInstance = new CanvasFrequencyChart(chartSlot, this.currentBundle.parsed.frequencies);
    }
  }
}
