import { SECTION_TITLES } from '../constants.ts';
import type { CimaDocSeccion, LeafletFrequencyCategory, ParsedLeafletData } from '../types.ts';

const ALLOWED_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'LI',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'SUP',
  'SUB',
  'BR',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD',
  'SPAN',
]);

const STRIP_COMPLETELY = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'FORM',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'BUTTON',
  'LINK',
  'META',
  'SVG',
  'IMG',
]);

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || '');
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toUpperCase();

  if (STRIP_COMPLETELY.has(tag)) {
    return null;
  }

  // Unwrap unknown tags safely by keeping their sanitized children
  if (!ALLOWED_TAGS.has(tag)) {
    const frag = doc.createDocumentFragment();
    el.childNodes.forEach((child) => {
      const cleanChild = sanitizeNode(child, doc);
      if (cleanChild) frag.appendChild(cleanChild);
    });
    return frag;
  }

  // Normalize h1/h2 inside prose to h3 for balanced hierarchy
  let targetTag = tag.toLowerCase();
  if (targetTag === 'h1' || targetTag === 'h2') {
    targetTag = 'h3';
  }

  const cleanEl = doc.createElement(targetTag);

  if (targetTag === 'td' || targetTag === 'th') {
    const colspan = el.getAttribute('colspan');
    const rowspan = el.getAttribute('rowspan');
    if (colspan && /^[0-9]{1,2}$/.test(colspan)) cleanEl.setAttribute('colspan', colspan);
    if (rowspan && /^[0-9]{1,2}$/.test(rowspan)) cleanEl.setAttribute('rowspan', rowspan);
  }

  el.childNodes.forEach((child) => {
    const cleanChild = sanitizeNode(child, doc);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  });

  // Drop empty whitespace-only paragraphs or spans created by Word-to-HTML conversion
  if (
    (targetTag === 'p' || targetTag === 'div' || targetTag === 'span') &&
    cleanEl.children.length === 0 &&
    !(cleanEl.textContent || '').replace(/\u00a0/g, ' ').trim()
  ) {
    return null;
  }

  return cleanEl;
}

export function sanitizeHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return '';
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(rawHtml, 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');
  const container = outDoc.createElement('div');

  parsedDoc.body.childNodes.forEach((child) => {
    const clean = sanitizeNode(child, outDoc);
    if (clean) container.appendChild(clean);
  });

  return container.innerHTML;
}

export function htmlToPlainText(rawHtml: string): string {
  if (!rawHtml) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  return (doc.body.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractFirstSentences(text: string, maxChars = 280): string {
  if (!text) return '';
  const cleaned = text
    .replace(/^(qué es .*? y para qué se utiliza|cómo tomar .*?|lea todo el prospecto.*?)\s*/i, '')
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  const cut = cleaned.slice(0, maxChars);
  const lastPeriod = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'));
  if (lastPeriod > 90) {
    return cut.slice(0, lastPeriod + 1).trim();
  }
  return `${cut.trim()}…`;
}

function extractListOrSentences(rawHtml: string, fallbackText: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const paragraphs = Array.from(doc.querySelectorAll('p, li'))
    .map((el) => (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 24 && !/^qué es|^cómo |^siga exactamente/i.test(line));

  if (paragraphs.length > 0) {
    return extractFirstSentences(paragraphs.slice(0, 2).join(' '), 300);
  }
  return extractFirstSentences(fallbackText, 300);
}

function extractWarnings(sec2Html: string): string[] {
  if (!sec2Html) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(sec2Html, 'text/html');
  const items = Array.from(doc.querySelectorAll('li'))
    .map((el) => (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length >= 16 && t.length <= 220);

  if (items.length > 0) {
    return items.slice(0, 4);
  }

  const plain = htmlToPlainText(sec2Html);
  const sentences = plain
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25 && s.length <= 220);
  return sentences.slice(0, 3);
}

const FREQUENCY_DEFS: {
  id: LeafletFrequencyCategory['id'];
  label: string;
  shortLabel: string;
  ratioLabel: string;
  percentEstimate: number;
  barRatio: number;
  regex: RegExp;
}[] = [
  {
    id: 'muy-frecuentes',
    label: 'Muy frecuentes',
    shortLabel: 'Muy frec.',
    ratioLabel: 'Más de 1 de cada 10 personas (≥ 10 %)',
    percentEstimate: 15,
    barRatio: 1.0,
    regex: /\bmuy frecuentes?\b/i,
  },
  {
    id: 'frecuentes',
    label: 'Frecuentes',
    shortLabel: 'Frecuentes',
    ratioLabel: 'Hasta 1 de cada 10 personas (1 % – 10 %)',
    percentEstimate: 5,
    barRatio: 0.78,
    regex: /(?<!muy\s)(?<!poco\s)\bfrecuentes?\b/i,
  },
  {
    id: 'poco-frecuentes',
    label: 'Poco frecuentes',
    shortLabel: 'Poco frec.',
    ratioLabel: 'Hasta 1 de cada 100 personas (0,1 % – 1 %)',
    percentEstimate: 0.5,
    barRatio: 0.56,
    regex: /\bpoco frecuentes?\b/i,
  },
  {
    id: 'raros',
    label: 'Raros',
    shortLabel: 'Raros',
    ratioLabel: 'Hasta 1 de cada 1.000 personas (0,01 % – 0,1 %)',
    percentEstimate: 0.05,
    barRatio: 0.36,
    regex: /(?<!muy\s)\brar[oa]s?\b/i,
  },
  {
    id: 'muy-raros',
    label: 'Muy raros',
    shortLabel: 'Muy raros',
    ratioLabel: 'Menos de 1 de cada 10.000 personas (< 0,01 %)',
    percentEstimate: 0.005,
    barRatio: 0.18,
    regex: /\bmuy rar[oa]s?\b/i,
  },
];

function extractFrequencyData(sec4Html: string): LeafletFrequencyCategory[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(sec4Html || '', 'text/html');
  const blocks = Array.from(doc.querySelectorAll('h1, h2, h3, h4, p, ul, ol, li'));

  const foundExamples = new Map<LeafletFrequencyCategory['id'], string[]>();
  const detectedSet = new Set<LeafletFrequencyCategory['id']>();

  let currentCat: LeafletFrequencyCategory['id'] | null = null;

  for (const el of blocks) {
    const text = (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    // Check if this block introduces a frequency category (prioritize specific phrases first)
    let matchedId: LeafletFrequencyCategory['id'] | null = null;
    if (/\bmuy frecuentes?\b/i.test(text) && text.length < 180) {
      matchedId = 'muy-frecuentes';
    } else if (/\bpoco frecuentes?\b/i.test(text) && text.length < 180) {
      matchedId = 'poco-frecuentes';
    } else if (/\bmuy rar[oa]s?\b/i.test(text) && text.length < 180) {
      matchedId = 'muy-raros';
    } else if (/\brar[oa]s?\b/i.test(text) && text.length < 180) {
      matchedId = 'raros';
    } else if (/\bfrecuentes?\b/i.test(text) && text.length < 180) {
      matchedId = 'frecuentes';
    } else if (/frecuencia no conocida/i.test(text) && text.length < 180) {
      currentCat = null;
      continue;
    }

    if (matchedId) {
      currentCat = matchedId;
      detectedSet.add(matchedId);
      if (!foundExamples.has(matchedId)) foundExamples.set(matchedId, []);
      continue;
    }

    if (currentCat && (el.tagName === 'LI' || el.tagName === 'P')) {
      const list = foundExamples.get(currentCat) || [];
      if (list.length < 4 && text.length > 4 && text.length < 130) {
        const cleaned = text.replace(/[.;:]+$/, '').trim();
        if (!list.includes(cleaned)) list.push(cleaned);
        foundExamples.set(currentCat, list);
      }
    }
  }

  // Fallback regex scan across full text if headings were formatted inline
  const fullPlain = htmlToPlainText(sec4Html);
  for (const def of FREQUENCY_DEFS) {
    if (def.regex.test(fullPlain)) {
      detectedSet.add(def.id);
    }
  }

  return FREQUENCY_DEFS.map((def) => ({
    id: def.id,
    label: def.label,
    shortLabel: def.shortLabel,
    ratioLabel: def.ratioLabel,
    percentEstimate: def.percentEstimate,
    barRatio: def.barRatio,
    examples: foundExamples.get(def.id) || [],
    detected: detectedSet.has(def.id),
  }));
}

export function parseLeafletSections(sections: CimaDocSeccion[], rawPhotosens = false): ParsedLeafletData {
  const cleanedSections: Record<string, string> = {};
  const speakableSections: { id: string; title: string; text: string }[] = [];

  for (const sec of sections) {
    const id = String(sec.seccion);
    const cleaned = sanitizeHtml(sec.contenido || '');
    cleanedSections[id] = cleaned;

    const plain = htmlToPlainText(cleaned);
    if (plain && id !== '0') {
      speakableSections.push({
        id,
        title: sec.titulo || SECTION_TITLES[id] || `Sección ${id}`,
        text: plain,
      });
    }
  }

  const sec1Plain = htmlToPlainText(cleanedSections['1'] || '');
  const sec2Plain = htmlToPlainText(cleanedSections['2'] || '');
  const sec3Plain = htmlToPlainText(cleanedSections['3'] || '');
  const sec4Plain = htmlToPlainText(cleanedSections['4'] || '');

  const summaryWhat = extractListOrSentences(cleanedSections['1'] || '', sec1Plain);
  const summaryHow = extractListOrSentences(cleanedSections['3'] || '', sec3Plain);
  const summaryWarnings = extractWarnings(cleanedSections['2'] || '');

  const photosensitivity =
    rawPhotosens ||
    /fotosensib|luz solar|exposición al sol|exposicion al sol|rayos uv|lámparas solares/i.test(
      `${sec2Plain} ${sec4Plain}`,
    );

  const frequencies = extractFrequencyData(cleanedSections['4'] || '');

  return {
    summaryWhat,
    summaryHow,
    summaryWarnings,
    photosensitivity,
    cleanedSections,
    speakableSections,
    frequencies,
  };
}
