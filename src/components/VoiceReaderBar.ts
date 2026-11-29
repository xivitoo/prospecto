export interface SpeakableSection {
  id: string;
  title: string;
  text: string;
}

export class VoiceReaderBar {
  private container: HTMLElement;
  private sections: SpeakableSection[] = [];
  private medName = '';
  private currentIndex = 0;
  private isPlaying = false;
  private rate: 0.9 | 1 | 1.2 = 1;
  private sleepMinutes: 0 | 15 | 30 | 60 = 0;
  private sleepEndAt: number | null = null;
  private sleepIntervalId: number | null = null;
  private waveCanvas: HTMLCanvasElement | null = null;
  private waveCtx: CanvasRenderingContext2D | null = null;
  private waveRafId: number | null = null;
  private wavePhase = 0;
  private supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  constructor(container: HTMLElement) {
    this.container = container;
    this.render();
  }

  public setMedicine(medName: string, sections: SpeakableSection[]): void {
    this.stop();
    this.medName = medName;
    this.sections = sections;
    this.currentIndex = 0;
    this.render();
  }

  public jumpToSectionId(sectionId: string): void {
    const idx = this.sections.findIndex((s) => s.id === sectionId);
    if (idx >= 0) {
      this.currentIndex = idx;
      if (this.isPlaying) {
        this.speakCurrent();
      } else {
        this.render();
      }
    }
  }

  private pickSpanishVoice(): SpeechSynthesisVoice | null {
    if (!this.supported) return null;
    const voices = window.speechSynthesis.getVoices();
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('es-es')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('es')) ||
      null
    );
  }

  private togglePlay(): void {
    if (!this.supported || this.sections.length === 0) return;
    if (this.isPlaying) {
      this.pause();
    } else {
      this.speakCurrent();
    }
  }

  private speakCurrent(): void {
    if (!this.supported || this.sections.length === 0) return;
    window.speechSynthesis.cancel();

    const sec = this.sections[this.currentIndex];
    if (!sec) return;

    const utterance = new SpeechSynthesisUtterance(`${sec.title}. ${sec.text}`);
    const voice = this.pickSpanishVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = 'es-ES';
    utterance.rate = this.rate;

    utterance.onend = () => {
      if (!this.isPlaying) return;
      if (this.currentIndex < this.sections.length - 1) {
        this.currentIndex += 1;
        this.speakCurrent();
      } else {
        this.isPlaying = false;
        this.clearSleepTimer();
        this.render();
      }
    };

    utterance.onerror = () => {
      this.isPlaying = false;
      this.render();
    };

    this.isPlaying = true;
    window.speechSynthesis.speak(utterance);
    this.render();
    this.startWaveLoop();
  }

  private pause(): void {
    if (!this.supported) return;
    window.speechSynthesis.cancel();
    this.isPlaying = false;
    this.render();
  }

  public stop(): void {
    if (this.supported) {
      window.speechSynthesis.cancel();
    }
    this.isPlaying = false;
    this.clearSleepTimer();
    if (this.waveRafId !== null) {
      cancelAnimationFrame(this.waveRafId);
      this.waveRafId = null;
    }
  }

  private prevSection(): void {
    if (this.sections.length === 0) return;
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    if (this.isPlaying) {
      this.speakCurrent();
    } else {
      this.render();
    }
  }

  private nextSection(): void {
    if (this.sections.length === 0) return;
    this.currentIndex = Math.min(this.sections.length - 1, this.currentIndex + 1);
    if (this.isPlaying) {
      this.speakCurrent();
    } else {
      this.render();
    }
  }

  private cycleRate(): void {
    const order: (0.9 | 1 | 1.2)[] = [0.9, 1, 1.2];
    const next = order[(order.indexOf(this.rate) + 1) % order.length];
    this.rate = next;
    if (this.isPlaying) {
      this.speakCurrent();
    } else {
      this.render();
    }
  }

  private cycleSleepTimer(): void {
    const order: (0 | 15 | 30 | 60)[] = [0, 15, 30, 60];
    const next = order[(order.indexOf(this.sleepMinutes) + 1) % order.length];
    this.sleepMinutes = next;
    this.clearSleepTimer();

    if (next > 0) {
      this.sleepEndAt = Date.now() + next * 60 * 1000;
      this.sleepIntervalId = window.setInterval(() => {
        if (!this.sleepEndAt) return;
        const remaining = this.sleepEndAt - Date.now();
        if (remaining <= 0) {
          this.pause();
          this.sleepMinutes = 0;
          this.clearSleepTimer();
          this.render();
        } else {
          const timerSpan = this.container.querySelector('[data-voice-timer]');
          if (timerSpan) timerSpan.textContent = this.formatRemaining(remaining);
        }
      }, 1000);
    }

    this.render();
  }

  private clearSleepTimer(): void {
    this.sleepEndAt = null;
    if (this.sleepIntervalId !== null) {
      clearInterval(this.sleepIntervalId);
      this.sleepIntervalId = null;
    }
  }

  private formatRemaining(ms: number): string {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  private startWaveLoop(): void {
    if (this.waveRafId !== null) cancelAnimationFrame(this.waveRafId);
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawFrame = () => {
      this.drawWaveform();
      if (this.isPlaying && !prefersReduced) {
        this.wavePhase += 0.14;
        this.waveRafId = requestAnimationFrame(drawFrame);
      } else {
        this.waveRafId = null;
      }
    };
    this.waveRafId = requestAnimationFrame(drawFrame);
  }

  private drawWaveform(): void {
    const canvas = this.waveCanvas;
    const ctx = this.waveCtx;
    if (!canvas || !ctx) return;

    const w = 68;
    const h = 24;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.classList.contains('dark');
    ctx.fillStyle = this.isPlaying
      ? isDark
        ? '#fafafa'
        : '#0a0a0a'
      : isDark
        ? '#525252'
        : '#a3a3a3';

    const bars = 12;
    const gap = 3;
    const barW = (w - (bars - 1) * gap) / bars;

    for (let i = 0; i < bars; i++) {
      const amp = this.isPlaying
        ? 0.28 + 0.72 * Math.abs(Math.sin(this.wavePhase + i * 0.55))
        : 0.16;
      const barH = Math.max(3, amp * (h - 4));
      const x = i * (barW + gap);
      const y = (h - barH) / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 1.5);
      ctx.fill();
    }
  }

  public render(): void {
    if (!this.supported || this.sections.length === 0) {
      this.container.innerHTML = '';
      this.container.classList.add('hidden');
      return;
    }

    this.container.classList.remove('hidden');
    const sec = this.sections[this.currentIndex];
    const timerLabel =
      this.sleepEndAt !== null
        ? this.formatRemaining(this.sleepEndAt - Date.now())
        : this.sleepMinutes > 0
          ? `${this.sleepMinutes}m`
          : 'Tempor.';

    this.container.innerHTML = `
      <div class="flex items-center gap-1.5 rounded-2xl border border-neutral-200 bg-white/95 px-2 py-1.5 shadow-sm backdrop-blur-md dark:border-neutral-800 dark:bg-[#171717]/95">
        <button
          type="button"
          data-voice-prev
          aria-label="Sección anterior"
          class="flex min-h-[44px] w-10 shrink-0 items-center justify-center rounded-xl text-neutral-600 transition duration-150 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:text-neutral-400 dark:hover:bg-[#1c1c1c] dark:hover:text-white dark:focus-visible:ring-white"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>
        </button>

        <button
          type="button"
          data-voice-play
          aria-label="${this.isPlaying ? 'Pausar lectura en voz alta' : 'Escuchar prospecto en voz alta'}"
          class="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white transition duration-150 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-white"
        >
          ${
            this.isPlaying
              ? '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
              : '<svg class="h-4 w-4 translate-x-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>'
          }
        </button>

        <button
          type="button"
          data-voice-next
          aria-label="Siguiente sección"
          class="flex min-h-[44px] w-10 shrink-0 items-center justify-center rounded-xl text-neutral-600 transition duration-150 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:text-neutral-400 dark:hover:bg-[#1c1c1c] dark:hover:text-white dark:focus-visible:ring-white"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
        </button>

        <div class="min-w-0 flex-1 px-1">
          <div class="truncate text-xs font-semibold text-neutral-950 dark:text-neutral-100">${this.escape(sec.title)}</div>
          <div class="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
            <span class="font-mono-tabular">${this.currentIndex + 1}/${this.sections.length}</span> · ${this.escape(this.medName)}
          </div>
        </div>

        <canvas data-voice-wave class="mono-filter hidden h-6 w-[68px] shrink-0 sm:block" aria-hidden="true"></canvas>

        <button
          type="button"
          data-voice-rate
          aria-label="Cambiar velocidad de lectura"
          class="font-mono-tabular flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 text-xs font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:ring-white"
        >
          ${this.rate}x
        </button>

        <button
          type="button"
          data-voice-sleep
          aria-label="Temporizador de pausa automática"
          class="font-mono-tabular flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 text-[11px] font-semibold text-neutral-950 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-800 dark:bg-[#1c1c1c] dark:text-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:ring-white"
        >
          <span data-voice-timer>${timerLabel}</span>
        </button>
      </div>
    `;

    this.waveCanvas = this.container.querySelector('[data-voice-wave]');
    this.waveCtx = this.waveCanvas ? this.waveCanvas.getContext('2d') : null;
    this.drawWaveform();

    this.container.querySelector('[data-voice-play]')?.addEventListener('click', () => this.togglePlay());
    this.container.querySelector('[data-voice-prev]')?.addEventListener('click', () => this.prevSection());
    this.container.querySelector('[data-voice-next]')?.addEventListener('click', () => this.nextSection());
    this.container.querySelector('[data-voice-rate]')?.addEventListener('click', () => this.cycleRate());
    this.container.querySelector('[data-voice-sleep]')?.addEventListener('click', () => this.cycleSleepTimer());
  }

  private escape(str: string): string {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}
