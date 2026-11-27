import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CIMA_BASE = 'https://cima.aemps.es/cima/rest';

const COMMON_QUERIES = [
  { param: 'nombre', query: 'gelocatil 1', category: 'Analgésicos y antitérmicos' },
  { param: 'nombre', query: 'ibuprofeno cinfa 600', category: 'Antiinflamatorios' },
  { param: 'nombre', query: 'nolotil 575', category: 'Analgésicos y antitérmicos' },
  { param: 'nombre', query: 'enantyum 25', category: 'Antiinflamatorios' },
  { param: 'nombre', query: 'omeprazol cinfa 20', category: 'Estómago y digestivo' },
  { param: 'nombre', query: 'almax 500', category: 'Estómago y digestivo' },
  { param: 'nombre', query: 'amoxicilina normon 500', category: 'Antibióticos' },
  { param: 'nombre', query: 'augmentine 875', category: 'Antibióticos' },
  { param: 'nombre', query: 'azitromicina cinfa 500', category: 'Antibióticos' },
  { param: 'nombre', query: 'loratadina cinfa 10', category: 'Alergia y antihistamínicos' },
  { param: 'nombre', query: 'cetirizina normon 10', category: 'Alergia y antihistamínicos' },
  { param: 'nombre', query: 'frenadol', category: 'Resfriado y tos' },
  { param: 'nombre', query: 'flumil', category: 'Resfriado y tos' },
  { param: 'nombre', query: 'ventolin 100', category: 'Respiratorio' },
  { param: 'nombre', query: 'adiro 100', category: 'Cardiovascular' },
  { param: 'nombre', query: 'simvastatina cinfa 20', category: 'Cardiovascular' },
  { param: 'nombre', query: 'metformina cinfa 850', category: 'Endocrino y diabetes' },
  { param: 'nombre', query: 'eutirox 50', category: 'Endocrino y tiroides' },
];

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Prospecto-Static-Backup/1.0',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

function pickBestCandidate(resultados) {
  if (!Array.isArray(resultados) || resultados.length === 0) return null;
  const withLeafletAndMarketed = resultados.find(
    (item) => item.comerc && Array.isArray(item.docs) && item.docs.some((d) => d.tipo === 2 && d.secc),
  );
  if (withLeafletAndMarketed) return withLeafletAndMarketed;

  const withLeaflet = resultados.find(
    (item) => Array.isArray(item.docs) && item.docs.some((d) => d.tipo === 2),
  );
  return withLeaflet || resultados[0];
}

async function run() {
  const seen = new Set();
  const entries = [];

  for (const item of COMMON_QUERIES) {
    try {
      const searchUrl = `${CIMA_BASE}/medicamentos?${item.param}=${encodeURIComponent(item.query)}&pagina=1`;
      const searchData = await fetchJson(searchUrl);
      const candidate = pickBestCandidate(searchData?.resultados);

      if (!candidate?.nregistro || seen.has(candidate.nregistro)) {
        continue;
      }

      const [detail, sections] = await Promise.all([
        fetchJson(`${CIMA_BASE}/medicamento?nregistro=${encodeURIComponent(candidate.nregistro)}`),
        fetchJson(`${CIMA_BASE}/docSegmentado/contenido/2?nregistro=${encodeURIComponent(candidate.nregistro)}`).catch(
          () => [],
        ),
      ]);

      seen.add(candidate.nregistro);

      entries.push({
        category: item.category,
        detail,
        sections: Array.isArray(sections) ? sections : [],
      });

      console.log(`Fetched ${candidate.nregistro}: ${detail.nombre}`);
      await new Promise((r) => setTimeout(r, 150));
    } catch (err) {
      console.warn(`Skipped "${item.query}": ${err.message}`);
    }
  }

  if (entries.length === 0) {
    console.warn('No medicines could be fetched; keeping existing backup if present.');
    process.exit(0);
  }

  const outDir = path.resolve(__dirname, '..', 'public', 'data');
  await fs.mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, 'common-meds.json');

  const payload = {
    updatedAt: new Date().toISOString(),
    count: entries.length,
    medicines: entries,
  };

  await fs.writeFile(outFile, JSON.stringify(payload), 'utf-8');
  console.log(`Saved ${entries.length} medicines to ${outFile}`);
}

run();
