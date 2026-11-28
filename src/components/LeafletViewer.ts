import {
  escapeHtml,
  formatShortMedName,
  getMedMonogram,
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
        <div class="h-8 w-3/4 animate-pulse rounded-xl bg-slate-200 dark:bg-[#2a3346]"></div>
        <div class="h-4 w-1/2 animate-pulse rounded-lg bg-slate-200 dark:bg-[#2a3346]"></div>
        <div class="h-36 w-full animate-pulse rounded-2xl bg-slate-200/80 dark:bg-[#242c3c]"></div>
        <div class="h-48 w-full animate-pulse rounded-2xl bg-slate-200/80 dark:bg-[#242c3c]"></div>
      </div>
    `;
  }

  public renderOfflineError(onShowOffline: () => void): void {
    this.chartInstance?.destroy();
    this.chartInstance = null;
    this.container.innerHTML = `
      <div class="mx-auto max-w-xl py-10">
        <div class="rounded-3xl border border-amber-200/80 bg-white p-6 text-center shadow-sm dark:border-[#fde68a]/25 dark:bg-[#242c3c]">
          <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">Sin conexión en este momento</h2>
          <p class="mt-2 text-sm text-slate-600 dark:text-slate-300">
            No se ha podido descargar este prospecto y no estaba guardado en tu dispositivo. Puedes reintentar la conexión o abrir tu botiquín y respaldo local.
          </p>
          <div class="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" data-viewer-retry class="flex h-11 items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30">
              Reintentar Online
            </button>
            <button type="button" data-viewer-offline class="flex h-11 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200 dark:hover:bg-[#343e52]">
              Ver botiquín y respaldo Offline
            </button>
          </div>
        </div>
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
      <div class="mx-auto flex max-w-2xl flex-col items-center justify-center py-12 text-center sm:py-20">
        <div class="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 dark:border-[#343e52] dark:bg-[#242c3c]">
          <h1 class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100" style="text-wrap: balance;">
            Prospectos oficiales en lectura clara
          </h1>
          <p class="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Busca cualquier medicamento autorizado por nombre, principio activo o Código Nacional de 6 dígitos para entender para qué sirve, cómo tomarlo, sus advertencias y la frecuencia de sus efectos adversos.
          </p>
          <div class="mt-5 grid gap-2 text-left text-xs text-slate-600 sm:grid-cols-3 dark:text-slate-300">
            <div class="rounded-2xl border border-slate-200/70 bg-slate-50 p-3 dark:border-[#343e52] dark:bg-[#2a3346]">
              <div class="font-semibold text-slate-900 dark:text-[#93c5fd]">Resumen claro</div>
              <div class="mt-0.5">Qué es, dosis y avisos clave de un vistazo.</div>
            </div>
            <div class="rounded-2xl border border-slate-200/70 bg-slate-50 p-3 dark:border-[#343e52] dark:bg-[#2a3346]">
              <div class="font-semibold text-slate-900 dark:text-[#6ee7b7]">Lectura en voz alta</div>
              <div class="mt-0.5">Escucha cada apartado y calcula tu próxima toma.</div>
            </div>
            <div class="rounded-2xl border border-slate-200/70 bg-slate-50 p-3 dark:border-[#343e52] dark:bg-[#2a3346]">
              <div class="font-semibold text-slate-900 dark:text-[#fde68a]">Botiquín Offline</div>
              <div class="mt-0.5">Guarda tus medicamentos habituales con etiquetas.</div>
            </div>
          </div>
        </div>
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
      `Prospecto de ${formatShortMedName(detail.nombre)}: ${deepUrl.toString()}`,
    )}`;

    const alertsHtml = this.buildAlertCards(detail, parsed.photosensitivity);
    const bodySectionHtml = this.buildSectionTabContent();

    this.container.innerHTML = `
      <article class="mx-auto max-w-3xl space-y-6 pb-8">
        <!-- Cabecera del medicamento -->
        <header class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
          <div class="flex items-start gap-4">
            <div class="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border ${mono.bgClass} ${mono.borderClass}">
              <span class="text-base font-bold tracking-tight ${mono.textClass}">${escapeHtml(mono.initials)}</span>
              <span class="text-[10px] font-medium leading-none opacity-80 ${mono.textClass}">${escapeHtml(mono.formShort)}</span>
            </div>
            <div class="min-w-0 flex-1">
              <h1 class="text-xl font-bold leading-snug text-slate-900 sm:text-2xl dark:text-slate-100" style="text-wrap: balance;">
                ${escapeHtml(formatShortMedName(detail.nombre))}
              </h1>
              <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
                ${escapeHtml(detail.pactivos || 'Principio activo no especificado')} · ${escapeHtml(lab)}
              </p>
              <p class="mt-1 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                CN ${escapeHtml(primaryCn)} · Reg. ${escapeHtml(detail.nregistro)}
              </p>
            </div>
          </div>

          <!-- Acciones del paciente -->
          <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-4 dark:border-[#343e52]">
            <button
              type="button"
              data-toggle-save
              class="flex min-h-10 items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] ${
                this.savedItem
                  ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-[#6ee7b7]/35 dark:bg-[#6ee7b7]/15 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/25'
                  : 'border-emerald-700/20 bg-emerald-700 text-white hover:bg-emerald-800 dark:border-[#6ee7b7]/30 dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30'
              }"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="${this.savedItem ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              <span>${this.savedItem ? `En botiquín (${escapeHtml(this.savedItem.tag)})` : 'Guardar en botiquín'}</span>
            </button>

            <a
              href="${whatsappHref}"
              target="_blank"
              rel="noopener noreferrer"
              class="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200 dark:hover:bg-[#343e52]"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              data-copy-link
              class="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200 dark:hover:bg-[#343e52]"
            >
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span data-copy-label>Copiar enlace</span>
            </button>
          </div>

          ${
            this.showTagEditor
              ? `
            <div class="mt-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-[#343e52] dark:bg-[#2a3346]">
              <div class="text-xs font-medium text-slate-600 dark:text-slate-300">Elige una etiqueta para tu botiquín</div>
              <div class="mt-2 flex flex-wrap gap-2">
                ${QUICK_CABINET_TAGS.map(
                  (tag) => `
                  <button type="button" data-quick-tag="${escapeHtml(tag)}" class="flex h-9 items-center rounded-lg border border-slate-200/80 bg-white px-3 text-xs font-medium text-slate-800 transition hover:bg-slate-100 active:scale-[0.98] dark:border-[#343e52] dark:bg-[#242c3c] dark:text-slate-200 dark:hover:bg-[#343e52]">
                    ${escapeHtml(tag)}
                  </button>
                `,
                ).join('')}
              </div>
              <form data-custom-tag-form class="mt-2.5 flex gap-2">
                <input
                  type="text"
                  maxlength="24"
                  value="${escapeHtml(this.savedItem?.tag || '')}"
                  placeholder="Etiqueta personalizada (ej. 💊 Diario)"
                  class="h-10 min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-[#343e52] dark:bg-[#1e2432] dark:text-slate-100"
                />
                <button type="submit" class="h-10 shrink-0 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7] dark:hover:bg-[#6ee7b7]/30">
                  Guardar
                </button>
                ${
                  this.savedItem
                    ? `<button type="button" data-remove-saved class="h-10 shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.98] dark:border-[#fda4af]/30 dark:bg-[#fda4af]/15 dark:text-[#fda4af]">Quitar</button>`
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
        <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
          <h2 class="text-base font-bold text-slate-900 dark:text-slate-100">Ficha técnica resumida</h2>
          <dl class="mt-3 divide-y divide-slate-200/70 text-sm dark:divide-[#343e52]">
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-slate-500 dark:text-slate-400">Código Nacional</dt>
              <dd class="font-mono-tabular text-slate-900 sm:col-span-2 dark:text-slate-100">${escapeHtml(cnList.slice(0, 4).join(', ') || '—')}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-slate-500 dark:text-slate-400">N.º de Registro</dt>
              <dd class="font-mono-tabular text-slate-900 sm:col-span-2 dark:text-slate-100">${escapeHtml(detail.nregistro)}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-slate-500 dark:text-slate-400">Laboratorio</dt>
              <dd class="text-slate-900 sm:col-span-2 dark:text-slate-100">${escapeHtml(lab)}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-slate-500 dark:text-slate-400">Principios activos</dt>
              <dd class="text-slate-900 sm:col-span-2 dark:text-slate-100">${escapeHtml(detail.pactivos || '—')}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-slate-500 dark:text-slate-400">Vía de administración</dt>
              <dd class="text-slate-900 sm:col-span-2 dark:text-slate-100">${escapeHtml(vias)}</dd>
            </div>
            <div class="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-3 sm:gap-4">
              <dt class="font-medium text-slate-500 dark:text-slate-400">Estado</dt>
              <dd class="text-slate-900 sm:col-span-2 dark:text-slate-100">${escapeHtml(estadoText)}</dd>
            </div>
          </dl>
        </section>

        <!-- Aviso médico discreto -->
        <footer class="px-2 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Información procedente de los prospectos oficiales publicados por la AEMPS (CIMA). Este contenido es meramente informativo y no sustituye en ningún caso el criterio de tu médico o farmacéutico.
        </footer>
      </article>
    `;

    this.bindViewerEvents(deepUrl.toString());
  }

  private buildAlertCards(detail: LoadedMedicineBundle['detail'], photosens: boolean): string {
    const cards: { title: string; desc: string; tone: 'sky' | 'mint' | 'amber' | 'rose' }[] = [];

    cards.push({
      title: detail.receta ? 'Requiere receta médica' : 'Sin receta médica',
      desc: detail.cpresc || (detail.receta ? 'Dispensación bajo prescripción.' : 'Medicamento no sujeto a prescripción.'),
      tone: detail.receta ? 'amber' : 'mint',
    });

    if (detail.conduc) {
      cards.push({
        title: 'Afecta a la conducción',
        desc: 'Puede alterar la capacidad para conducir o manejar maquinaria.',
        tone: 'amber',
      });
    }

    if (photosens) {
      cards.push({
        title: 'Fotosensibilidad',
        desc: 'Precaución ante exposición solar directa o radiación UV.',
        tone: 'amber',
      });
    }

    if (detail.triangulo) {
      cards.push({
        title: 'Seguimiento adicional (▼)',
        desc: 'Medicamento sujeto a seguimiento adicional de seguridad.',
        tone: 'rose',
      });
    }

    if (detail.psum) {
      cards.push({
        title: 'Problemas de suministro',
        desc: 'Aviso de suministro registrado. Consulta con tu farmacia.',
        tone: 'rose',
      });
    }

    if (detail.generico) {
      cards.push({
        title: 'Medicamento genérico (EFG)',
        desc: 'Equivalente farmacéutico genérico con igual principio activo.',
        tone: 'sky',
      });
    }

    if (detail.materialesInf) {
      cards.push({
        title: 'Materiales informativos',
        desc: 'Cuenta con guías informativas adicionales de seguridad.',
        tone: 'sky',
      });
    }

    const toneMap = {
      sky: 'border-sky-200/80 bg-sky-50/70 text-sky-900 dark:border-[#93c5fd]/25 dark:bg-[#242c3c] dark:text-[#93c5fd]',
      mint: 'border-emerald-200/80 bg-emerald-50/70 text-emerald-900 dark:border-[#6ee7b7]/25 dark:bg-[#242c3c] dark:text-[#6ee7b7]',
      amber: 'border-amber-200/80 bg-amber-50/70 text-amber-900 dark:border-[#fde68a]/25 dark:bg-[#242c3c] dark:text-[#fde68a]',
      rose: 'border-rose-200/80 bg-rose-50/70 text-rose-900 dark:border-[#fda4af]/25 dark:bg-[#242c3c] dark:text-[#fda4af]',
    };

    return `
      <section aria-label="Alertas rápidas" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        ${cards
          .map(
            (c) => `
          <div class="rounded-2xl border p-3.5 ${toneMap[c.tone]}">
            <div class="text-xs font-bold">${escapeHtml(c.title)}</div>
            <div class="mt-0.5 text-xs text-slate-700 dark:text-slate-300">${escapeHtml(c.desc)}</div>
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
        return `<p class="text-sm text-slate-500 dark:text-slate-400">Esta sección no está disponible en formato segmentado para este medicamento.</p>`;
      }
      return `
        <h2 class="mb-3 text-lg font-bold text-slate-900 dark:text-slate-100" style="text-wrap: balance;">${escapeHtml(heading)}</h2>
        <div class="leaflet-prose text-slate-800 dark:text-slate-200">${html}</div>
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
                  <div class="${idx > 0 ? 'border-t border-slate-200/70 pt-6 dark:border-[#343e52]' : ''}">
                    <h3 class="mb-3 text-lg font-bold text-slate-900 dark:text-slate-100" style="text-wrap: balance;">${escapeHtml(title)}</h3>
                    <div class="leaflet-prose text-slate-800 dark:text-slate-200">${html}</div>
                  </div>
                `;
              })
              .join('')
          : `<p class="text-sm text-slate-500 dark:text-slate-400">El texto completo del prospecto no está disponible en formato segmentado para este medicamento.</p>`;

      return `
        <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
          <h2 class="text-base font-bold text-slate-900 dark:text-slate-100">En resumen</h2>
          <div class="mt-4 grid gap-3">
            <div class="rounded-2xl border border-sky-200/70 bg-sky-50/50 p-4 dark:border-[#93c5fd]/20 dark:bg-[#2a3346]">
              <div class="text-xs font-bold text-sky-800 dark:text-[#93c5fd]">Qué es y para qué sirve</div>
              <p class="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200">${escapeHtml(parsed.summaryWhat || 'Consulta el prospecto completo debajo.')}</p>
            </div>
            <div class="rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-4 dark:border-[#6ee7b7]/20 dark:bg-[#2a3346]">
              <div class="text-xs font-bold text-emerald-800 dark:text-[#6ee7b7]">Cómo tomarlo</div>
              <p class="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200">${escapeHtml(parsed.summaryHow || 'Sigue exactamente la pauta indicada por tu médico o en el prospecto completo.')}</p>
            </div>
            <div class="rounded-2xl border border-amber-200/70 bg-amber-50/50 p-4 dark:border-[#fde68a]/20 dark:bg-[#2a3346]">
              <div class="text-xs font-bold text-amber-800 dark:text-[#fde68a]">Avisos clave</div>
              ${
                parsed.summaryWarnings.length > 0
                  ? `<ul class="mt-1.5 space-y-1 text-sm text-slate-800 dark:text-slate-200">${parsed.summaryWarnings
                      .map((w) => `<li>• ${escapeHtml(w)}</li>`)
                      .join('')}</ul>`
                  : `<p class="mt-1 text-sm text-slate-700 dark:text-slate-300">Revisa las advertencias en el prospecto completo antes de iniciar el tratamiento.</p>`
              }
            </div>
          </div>
        </section>

        <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
          <div class="mb-5 border-b border-slate-200/70 pb-4 dark:border-[#343e52]">
            <h2 class="text-lg font-bold text-slate-900 dark:text-slate-100">Prospecto completo</h2>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Texto oficial íntegro de la AEMPS</p>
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
        <section class="rounded-3xl border border-emerald-200/80 bg-white p-5 sm:p-6 dark:border-[#6ee7b7]/25 dark:bg-[#242c3c]">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-base font-bold text-slate-900 dark:text-[#6ee7b7]">Recordatorio visual de próxima toma</h2>
            <span class="text-xs text-slate-500 dark:text-slate-400">Calcula tu pauta horaria</span>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            ${[4, 6, 8, 12, 24]
              .map(
                (h) => `
              <button
                type="button"
                data-dose-interval="${h}"
                class="font-mono-tabular flex min-h-10 items-center justify-center rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                  this.doseIntervalHours === h
                    ? 'border-emerald-700/30 bg-emerald-700 text-white dark:border-[#6ee7b7]/35 dark:bg-[#6ee7b7]/20 dark:text-[#6ee7b7]'
                    : 'border-slate-200/80 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#343e52] dark:bg-[#2a3346] dark:text-slate-200 dark:hover:bg-[#343e52]'
                }"
              >
                Cada ${h} h
              </button>
            `,
              )
              .join('')}
            <label class="ml-auto flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Primera toma</span>
              <input
                type="time"
                data-dose-time
                value="${escapeHtml(this.doseStartTime)}"
                class="font-mono-tabular h-10 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-[#343e52] dark:bg-[#1e2432] dark:text-slate-100"
              />
            </label>
          </div>
          <div class="mt-3 rounded-2xl border border-slate-200/70 bg-slate-50 px-4 py-3 text-sm dark:border-[#343e52] dark:bg-[#2a3346]">
            <span class="text-slate-600 dark:text-slate-300">Próxima toma: </span>
            <strong class="font-mono-tabular text-emerald-700 dark:text-[#6ee7b7]">${nextDoses[0]}</strong>
            <span class="text-slate-500 dark:text-slate-400"> · Siguientes: </span>
            <span class="font-mono-tabular text-slate-800 dark:text-slate-200">${nextDoses.slice(1).join(', ')}</span>
          </div>
        </section>

        <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
          ${getSecHtml('3', '3. Cómo tomar o usar este medicamento')}
        </section>
      `;
    }

    if (this.activeTab === 'efectos') {
      return `
        <div data-freq-chart-slot></div>
        <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
          ${getSecHtml('4', '4. Posibles efectos adversos')}
        </section>
      `;
    }

    return `
      <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
        ${getSecHtml('2', '2. Qué necesita saber antes de empezar a tomar este medicamento')}
      </section>
      <section class="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-[#343e52] dark:bg-[#242c3c]">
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
