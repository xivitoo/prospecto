import type { SearchFilter, ViewerSectionTab } from './types.ts';

export const BASE_URL = import.meta.env.BASE_URL || '/';

export const LOGO_URL = `${BASE_URL}assets/aistudio/Gemini_Generated_Image_cdk6gecdk6gecdk6_896b9040.jpg`;

export const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

export const KOFI_DONATION_URL = 'https://ko-fi.com/U1D02BMLEE';

export const SUITE_HOME_URL = 'https://xivitoo.github.io/';

export const ARROW_LEFT_SVG =
  '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';

export function renderBackToSuiteLink(compact = false): string {
  const sizeClass = compact
    ? 'h-9 px-2.5 text-xs gap-1.5'
    : 'min-h-[44px] px-3 text-xs gap-2';
  return `
    <a
      href="${SUITE_HOME_URL}"
      aria-label="Volver a la Suite"
      class="inline-flex shrink-0 items-center whitespace-nowrap rounded-xl border border-neutral-200 bg-neutral-50 font-semibold text-neutral-800 transition duration-150 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 active:scale-[0.98] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700 dark:focus-visible:ring-white ${sizeClass}"
    >
      ${ARROW_LEFT_SVG}
      <span>Volver a la Suite</span>
    </a>
  `;
}

export const KOFI_CUP_SVG =
  '<svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M3 8h15v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M10.5 11.2c-.6-.7-1.7-.7-2.2 0-.5.6-.4 1.6.2 2.2l2 1.8 2-1.8c.6-.6.7-1.6.2-2.2-.5-.7-1.6-.7-2.2 0Z" fill="currentColor" stroke="none"/></svg>';

export const QUICK_CABINET_TAGS = ['🏠 Casa', '✈️ Viaje', '💼 Trabajo'] as const;

export const VIEWER_TABS: { id: ViewerSectionTab; label: string; shortLabel: string }[] = [
  { id: 'resumen', label: 'Resumen', shortLabel: 'Resumen' },
  { id: 'como-tomar', label: 'Cómo tomar', shortLabel: 'Cómo tomar' },
  { id: 'efectos', label: 'Efectos', shortLabel: 'Efectos' },
  { id: 'avisos', label: 'Avisos', shortLabel: 'Avisos' },
];

export const SEARCH_FILTERS: { id: SearchFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'otc', label: 'Sin receta' },
  { id: 'rx', label: 'Con receta' },
  { id: 'generic', label: 'Genéricos' },
];

export const SECTION_TITLES: Record<string, string> = {
  '0': 'Introducción',
  '1': 'Qué es y para qué se utiliza',
  '2': 'Qué necesita saber antes de tomarlo',
  '3': 'Cómo tomar o usar este medicamento',
  '4': 'Posibles efectos adversos',
  '5': 'Conservación',
  '6': 'Contenido del envase e información adicional',
};

const MONO_PALETTES = [
  {
    bg: 'bg-neutral-900 dark:bg-white',
    text: 'text-white dark:text-neutral-950',
    border: 'border-neutral-900 dark:border-white',
  },
  {
    bg: 'bg-neutral-200 dark:bg-[#1c1c1c]',
    text: 'text-neutral-950 dark:text-neutral-100',
    border: 'border-neutral-300 dark:border-neutral-800',
  },
  {
    bg: 'bg-neutral-100 dark:bg-[#0f0f0f]',
    text: 'text-neutral-900 dark:text-neutral-200',
    border: 'border-neutral-200 dark:border-neutral-800',
  },
  {
    bg: 'bg-neutral-800 dark:bg-neutral-200',
    text: 'text-white dark:text-neutral-950',
    border: 'border-neutral-800 dark:border-neutral-200',
  },
];

export interface MedMonogram {
  initials: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  formShort: string;
}

export function getMedMonogram(nombre: string, formaNombre?: string): MedMonogram {
  const cleanName = (nombre || 'M').replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s]/g, '').trim();
  const words = cleanName.split(/\s+/).filter(Boolean);
  let initials = 'PR';
  if (words.length >= 2) {
    initials = `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
  } else if (words.length === 1) {
    initials = words[0].slice(0, 2).toUpperCase();
  }

  const seedSource = `${formaNombre || ''}${cleanName.slice(0, 6)}`;
  let hash = 0;
  for (let i = 0; i < seedSource.length; i++) {
    hash = (hash * 31 + seedSource.charCodeAt(i)) >>> 0;
  }

  const palette = MONO_PALETTES[hash % MONO_PALETTES.length];
  const formLower = (formaNombre || '').toLowerCase();
  let formShort = 'Comp.';
  if (formLower.includes('cápsula') || formLower.includes('capsula')) formShort = 'Cáps.';
  else if (formLower.includes('jarabe') || formLower.includes('solución oral') || formLower.includes('solucion oral'))
    formShort = 'Oral';
  else if (formLower.includes('sobre') || formLower.includes('granulado')) formShort = 'Sobres';
  else if (formLower.includes('inhal')) formShort = 'Inhal.';
  else if (formLower.includes('inyect')) formShort = 'Inyec.';
  else if (formLower.includes('crema') || formLower.includes('pomada') || formLower.includes('gel')) formShort = 'Tópico';
  else if (formLower.includes('colirio') || formLower.includes('gotas')) formShort = 'Gotas';

  return {
    initials,
    bgClass: palette.bg,
    textClass: palette.text,
    borderClass: palette.border,
    formShort,
  };
}

export function formatShortMedName(nombre: string): string {
  if (!nombre) return '';
  return nombre
    .replace(/\s+EFG$/i, ' EFG')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
