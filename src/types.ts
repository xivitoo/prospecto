export interface CimaDoc {
  tipo: number;
  url: string;
  urlHtml?: string;
  secc?: boolean;
  fecha?: number;
}

export interface CimaPrincipioActivo {
  id: number;
  codigo?: string;
  nombre: string;
  cantidad?: string;
  unidad?: string;
  orden?: number;
}

export interface CimaVia {
  id: number;
  nombre: string;
}

export interface CimaPresentacion {
  cn: string;
  nombre: string;
  estado?: { aut?: number | null; rev?: number | null };
  comerc?: boolean;
  psum?: boolean;
}

export interface CimaForma {
  id: number;
  nombre: string;
}

export interface CimaMedicamentoResumen {
  nregistro: string;
  nombre: string;
  pactivos?: string;
  labtitular?: string;
  labcomercializador?: string;
  cpresc?: string;
  comerc?: boolean;
  receta?: boolean;
  generico?: boolean;
  conduc?: boolean;
  triangulo?: boolean;
  huerfano?: boolean;
  biosimilar?: boolean;
  psum?: boolean;
  notas?: boolean;
  materialesInf?: boolean;
  ema?: boolean;
  fotosensibilidad?: boolean;
  docs?: CimaDoc[];
  viasAdministracion?: CimaVia[];
  formaFarmaceutica?: CimaForma;
  formaFarmaceuticaSimplificada?: CimaForma;
  dosis?: string;
}

export interface CimaMedicamentoDetalle extends CimaMedicamentoResumen {
  estado?: { aut?: number | null; rev?: number | null; susp?: number | null };
  principiosActivos?: CimaPrincipioActivo[];
  presentaciones?: CimaPresentacion[];
  atcs?: { codigo: string; nombre: string; nivel: number }[];
}

export interface CimaDocSeccion {
  seccion: string;
  titulo: string;
  contenido: string;
}

export interface CommonMedEntry {
  category: string;
  detail: CimaMedicamentoDetalle;
  sections: CimaDocSeccion[];
}

export interface CommonMedsBackup {
  updatedAt: string;
  count: number;
  medicines: CommonMedEntry[];
}

export type SearchFilter = 'all' | 'otc' | 'rx' | 'generic';
export type PanelTab = 'search' | 'frequent' | 'cabinet';
export type ViewerSectionTab = 'resumen' | 'como-tomar' | 'efectos' | 'avisos';
export type SheetHeight = 'min' | 'mid' | 'full';
export type ThemeMode = 'light' | 'dark';
export type ConnectionState = 'online' | 'offline';

export interface SavedCabinetItem {
  nregistro: string;
  nombre: string;
  labtitular: string;
  pactivos: string;
  formaNombre: string;
  receta: boolean;
  generico: boolean;
  conduc: boolean;
  triangulo: boolean;
  tag: string;
  savedAt: number;
}

export interface HistoryItem {
  nregistro: string;
  nombre: string;
  pactivos: string;
  formaNombre: string;
  viewedAt: number;
}

export interface LeafletFrequencyCategory {
  id: 'muy-frecuentes' | 'frecuentes' | 'poco-frecuentes' | 'raros' | 'muy-raros';
  label: string;
  shortLabel: string;
  ratioLabel: string;
  percentEstimate: number;
  barRatio: number;
  examples: string[];
  detected: boolean;
}

export interface ParsedLeafletData {
  summaryWhat: string;
  summaryHow: string;
  summaryWarnings: string[];
  photosensitivity: boolean;
  cleanedSections: Record<string, string>;
  speakableSections: { id: string; title: string; text: string }[];
  frequencies: LeafletFrequencyCategory[];
}

export interface LoadedMedicineBundle {
  detail: CimaMedicamentoDetalle;
  sections: CimaDocSeccion[];
  parsed: ParsedLeafletData;
  fromCache: boolean;
  offlineSource: boolean;
}
