import type { LeafletFrequencyCategory } from '../types.ts';

interface BarBounds {
  x: number;
  y: number;
  w: number;
  h: number;
  item: LeafletFrequencyCategory;
}

const LIGHT_GRAYSCALE: Record<LeafletFrequencyCategory['id'], string> = {
  'muy-frecuentes': '#0a0a0a',
  frecuentes: '#262626',
  'poco-frecuentes': '#525252',
  raros: '#737373',
  'muy-raros': '#a3a3a3',
};

const DARK_GRAYSCALE: Record<LeafletFrequencyCategory['id'], string> = {
  'muy-frecuentes': '#fafafa',
  frecuentes: '#d4d4d4',
  'poco-frecuentes': '#a3a3a3',
  raros: '#737373',
  'muy-raros': '#525252',
};

export class CanvasFrequencyChart {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private tooltipEl: HTMLElement;
  private ctx: CanvasRenderingContext2D | null;
  private categories: LeafletFrequencyCategory[] = [];
  private barBounds: BarBounds[] = [];
  private activeIndex = 0;
  private animProgress = 0;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private prefersReducedMotion = false;

  constructor(container: HTMLElement, categories: LeafletFrequencyCategory[]) {
    this.container = container;
    this.categories = categories;
    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const firstDetected = categories.findIndex((c) => c.detected);
    this.activeIndex = firstDetected >= 0 ? firstDetected : 0;

    this.container.innerHTML = '';
    this.container.className =
      'rounded-3xl border border-neutral-200 bg-white/95 p-4 sm:p-6 dark:border-neutral-800 dark:bg-[#171717]/95';

    const header = document.createElement('div');
    header.className = 'mb-3 flex flex-wrap items-baseline justify-between gap-2';
    header.innerHTML = `
      <div>
        <h3 class="text-sm font-semibold text-neutral-950 dark:text-neutral-100">Frecuencia de efectos adversos</h3>
        <p class="text-xs text-neutral-500 dark:text-neutral-400">Toca o pasa el cursor sobre cada nivel para ver su probabilidad y ejemplos del prospecto</p>
      </div>
    `;
    this.container.appendChild(header);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mono-filter block w-full cursor-pointer touch-manipulation';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Gráfico de frecuencias de efectos adversos');
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className =
      'mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs transition-colors dark:border-neutral-800 dark:bg-[#1c1c1c]';
    this.container.appendChild(this.tooltipEl);

    this.bindEvents();
    this.updateTooltip();
    this.startAnimation();
  }

  private isDark(): boolean {
    return document.documentElement.classList.contains('dark');
  }

  private bindEvents(): void {
    const handlePointer = (clientX: number, clientY: number) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const idx = this.barBounds.findIndex(
        (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
      );
      if (idx >= 0 && idx !== this.activeIndex) {
        this.activeIndex = idx;
        this.updateTooltip();
        this.draw();
      }
    };

    this.canvas.addEventListener('pointermove', (e) => {
      handlePointer(e.clientX, e.clientY);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      handlePointer(e.clientX, e.clientY);
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.draw();
      });
      this.resizeObserver.observe(this.container);
    }
  }

  private startAnimation(): void {
    if (this.prefersReducedMotion) {
      this.animProgress = 1;
      this.draw();
      return;
    }

    const start = performance.now();
    const duration = 520;

    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      this.animProgress = 1 - Math.pow(1 - t, 3);
      this.draw();
      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.rafId = null;
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  public redrawTheme(): void {
    this.draw();
    this.updateTooltip();
  }

  private updateTooltip(): void {
    const cat = this.categories[this.activeIndex];
    if (!cat) return;

    const statusText = cat.detected
      ? 'Mencionado en el prospecto'
      : 'No especificado explícitamente';
    const examplesHtml =
      cat.examples.length > 0
        ? `<ul class="mt-2 space-y-1 text-neutral-700 dark:text-neutral-300">${cat.examples
            .map((ex) => `<li class="flex items-start gap-1.5"><span aria-hidden="true">•</span><span>${this.escape(ex)}</span></li>`)
            .join('')}</ul>`
        : `<p class="mt-1.5 text-neutral-500 dark:text-neutral-400">Consulta el texto completo inferior para ver los detalles de este apartado.</p>`;

    this.tooltipEl.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-neutral-950 dark:text-neutral-100">${this.escape(cat.label)}</span>
        <span class="font-mono-tabular text-[11px] text-neutral-600 dark:text-neutral-300">${this.escape(cat.ratioLabel)}</span>
      </div>
      <div class="mt-1 text-[11px] font-medium ${
        cat.detected ? 'text-neutral-950 dark:text-white' : 'text-neutral-500 dark:text-neutral-400'
      }">${statusText}</div>
      ${examplesHtml}
    `;
  }

  private escape(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  public draw(): void {
    if (!this.ctx) return;
    const width = Math.max(260, this.container.clientWidth - 48);
    const rowHeight = 40;
    const height = this.categories.length * rowHeight + 8;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const dark = this.isDark();
    const labelWidth = width < 400 ? 96 : 124;
    const ratioWidth = width < 400 ? 58 : 74;
    const trackX = labelWidth + 8;
    const trackW = Math.max(80, width - trackX - ratioWidth - 8);
    const trackH = 14;

    this.barBounds = [];

    const ratioShortMap: Record<LeafletFrequencyCategory['id'], string> = {
      'muy-frecuentes': '≥ 1 / 10',
      frecuentes: '1 / 100',
      'poco-frecuentes': '1 / 1.000',
      raros: '1 / 10.000',
      'muy-raros': '< 1 / 10k',
    };

    this.categories.forEach((cat, idx) => {
      const rowY = idx * rowHeight + 4;
      const isActive = idx === this.activeIndex;

      this.barBounds.push({
        x: 0,
        y: rowY,
        w: width,
        h: rowHeight - 2,
        item: cat,
      });

      if (isActive) {
        ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(10, 10, 10, 0.05)';
        this.roundRect(ctx, 0, rowY, width, rowHeight - 4, 10);
        ctx.fill();
      }

      ctx.font = `${isActive ? '600' : '500'} 12px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = cat.detected
        ? dark
          ? '#fafafa'
          : '#0a0a0a'
        : dark
          ? '#737373'
          : '#737373';
      const labelText = width < 400 ? cat.shortLabel : cat.label;
      ctx.fillText(labelText, 8, rowY + (rowHeight - 4) / 2);

      const barY = rowY + (rowHeight - 4 - trackH) / 2;
      ctx.fillStyle = dark ? '#0f0f0f' : '#f5f5f5';
      this.roundRect(ctx, trackX, barY, trackW, trackH, 7);
      ctx.fill();

      const fillW = Math.max(12, trackW * cat.barRatio * this.animProgress);
      const baseColor = dark ? DARK_GRAYSCALE[cat.id] : LIGHT_GRAYSCALE[cat.id];
      ctx.globalAlpha = cat.detected ? (isActive ? 1 : 0.85) : 0.24;
      ctx.fillStyle = baseColor;
      this.roundRect(ctx, trackX, barY, fillW, trackH, 7);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.font = `500 11px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillStyle = dark ? '#a3a3a3' : '#525252';
      ctx.fillText(ratioShortMap[cat.id], width - 8, rowY + (rowHeight - 4) / 2);
    });
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
  }
}
