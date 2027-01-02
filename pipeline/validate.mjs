/**
 * Etapa 4 do ciclo: validar a extração e gravar as perguntas publicáveis.
 *
 * A regra que sustenta o projeto é simples: a citação precisa existir, palavra
 * por palavra, no abstract do artigo. Se o modelo parafraseou ou inventou, a
 * pergunta é rejeitada aqui — antes de chegar ao site.
 *
 * Uso:
 *   node pipeline/validate.mjs --answers data/runs/2026-12-01-extracted.json
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QUESTIONS_DIR = join(ROOT, 'data', 'questions');
const IDMAP_PATH = join(ROOT, 'data', 'idmap.json');

/** Tipos de lacuna aceitos. */
export const KINDS = [
  'evidencia_conflitante',
  'populacao_nao_estudada',
  'fenomeno_pouco_estudado',
  'mecanismo_desconhecido',
  'instrumento_nao_validado',
  'lacuna_de_intervencao',
  'lacuna_de_dados',
  'lacuna_metodologica',
  'falta_de_consenso',
  'proximo_passo',
];

/** Temas aceitos. */
export const TOPICS = [
  'psicologia-clinica',
  'saude-mental',
  'psicologia-do-desenvolvimento',
  'psicologia-educacional',
  'psicologia-social',
  'psicologia-organizacional',
  'neuropsicologia',
  'psicometria',
  'saude-publica',
];

/** Rótulos de seção que às vezes ficam colados ao início da frase. */
const LEADING_LABEL =
  /^(Background|Introduction|Objetivo|Objetivos|Método|Metodo|Métodos|Metodos|Resultados|Conclusão|Conclusões|Conclusion|Conclusions|Methods|Results|Objective|Objectives|Introdution|Introducción|Introduccion|Resumen|Resumo|Discussion|Discussion and conclusion)\s*[:：-]?\s*/i;

function normalize(text) {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function hash(text) {
  return createHash('sha1').update(normalize(text)).digest('hex').slice(0, 12);
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

/**
 * Remove rótulos de seção colados à citação, preservando o restante do texto.
 *
 * @param {string} quote Citação como veio do modelo.
 * @returns {string} Citação sem o rótulo inicial.
 */
function stripLabel(quote) {
  return quote.replace(LEADING_LABEL, '').trim();
}

/**
 * Confere se a citação aparece no abstract.
 *
 * @param {string} quote Citação.
 * @param {string} abstract Abstract completo.
 * @returns {boolean} Verdadeiro quando a citação é literal.
 */
function isVerbatim(quote, abstract) {
  return normalize(abstract).includes(normalize(quote));
}

/** Marcadores exclusivos de cada idioma (palavras comuns a mais de um ficam de fora). */
const LANGUAGE_MARKERS = {
  pt: /(?<!\p{L})(?:\p{L}*ç(?:ão|ões)|não|são|uma|dos|das|pelo|pela|ao|à|um|nenhum|nenhuma|foi|foram|sem|também|ainda|estudos|pesquisas)(?!\p{L})/gu,
  es: /(?<!\p{L})(?:\p{L}*ción|\p{L}*ciones|la|las|los|del|una|es|son|más|está|están|fue|fueron|sin|también|todavía|estudios)(?!\p{L})|ñ/gu,
  en: /(?<!\p{L})(?:the|of|and|is|are|was|were|be|been|has|have|with|this|that|these|which|remain|remains|remained|whereas|while|although|however|whether|how|further|studies|research|needed|unclear|unknown|understudied|little|few)(?!\p{L})/gu,
};

/**
 * Detecta o idioma da citação para decidir se a tradução é obrigatória.
 *
 * Conta marcadores exclusivos de português, espanhol e inglês e fica com o
 * idioma que tiver mais. O idioma do artigo só decide quando não há marcadores
 * ou há empate: o metadado do artigo descreve o artigo, não a frase (um artigo
 * catalogado como pt pode ter o abstract em inglês).
 *
 * Os limites de palavra usam \p{L} porque \b, mesmo com a flag u, não trata
 * letras acentuadas como letras ("à", "más", "ñ").
 *
 * @param {string} text Texto da citação.
 * @param {string} fallback Idioma do artigo, usado quando não há marcadores ou há empate.
 * @returns {'pt' | 'es' | 'en' | string} Idioma detectado.
 */
export function detectLanguage(text, fallback) {
  const lowered = text.toLowerCase();
  const hits = Object.entries(LANGUAGE_MARKERS).map(([language, pattern]) => [
    language,
    (lowered.match(pattern) ?? []).length,
  ]);
  const best = Math.max(...hits.map(([, count]) => count));
  const leaders = hits.filter(([, count]) => count === best).map(([language]) => language);

  if (best > 0 && leaders.length === 1) return leaders[0];
  if (fallback && leaders.includes(fallback)) return fallback;
  return fallback ?? 'en';
}

function nextId(existing) {
  let max = 0;
  for (const id of existing) {
    const match = /^q-\d{4}-(\d{4})$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max;
}

async function main() {
  const answersPath = arg('answers', null);
  if (!answersPath) {
    console.error('Uso: node pipeline/validate.mjs --answers data/runs/<data>-extracted.json');
    process.exitCode = 1;
    return;
  }

  const answers = JSON.parse(await readFile(answersPath, 'utf8'));
  const run = answers.run;

  const batch = JSON.parse(await readFile(join(ROOT, 'data', 'runs', `${run}-candidates.json`), 'utf8'));
  const shortlist = JSON.parse(await readFile(join(ROOT, 'data', 'runs', `${run}-shortlist.json`), 'utf8'));

  const papers = new Map(batch.papers.map((paper) => [paper.id, paper]));
  const candidates = new Map(shortlist.candidates.map((candidate, index) => [index + 1, candidate]));

  const idmap = JSON.parse(await readFile(IDMAP_PATH, 'utf8').catch(() => '{}'));
  await mkdir(QUESTIONS_DIR, { recursive: true });
  const existing = (await readdir(QUESTIONS_DIR)).filter((name) => name.endsWith('.json')).map((name) => name.replace('.json', ''));
  let counter = nextId(existing);

  const accepted = [];
  const rejected = [];
  const seenKeys = new Set(Object.values(idmap));

  for (const answer of answers.questions) {
    const candidate = candidates.get(answer.index);
    const problem = !candidate
      ? 'índice inexistente no lote'
      : !papers.get(candidate.paper_id)
        ? 'artigo não encontrado no lote'
        : null;

    if (problem) {
      rejected.push({ index: answer.index, title: answer.title, reason: problem });
      continue;
    }

    const paper = papers.get(candidate.paper_id);
    const quote = stripLabel(answer.quote ?? candidate.sentence);

    if (!isVerbatim(quote, paper.abstract)) {
      rejected.push({ index: answer.index, title: answer.title, reason: 'citação não encontrada literalmente no abstract' });
      continue;
    }

    if (!KINDS.includes(answer.kind)) {
      rejected.push({ index: answer.index, title: answer.title, reason: `tipo desconhecido: ${answer.kind}` });
      continue;
    }

    if (!TOPICS.includes(answer.topic)) {
      rejected.push({ index: answer.index, title: answer.title, reason: `tema desconhecido: ${answer.topic}` });
      continue;
    }

    if (!answer.title || answer.title.length > 120) {
      rejected.push({ index: answer.index, title: answer.title, reason: 'título vazio ou acima de 120 caracteres' });
      continue;
    }

    const language = detectLanguage(quote, paper.language);
    if (language !== 'pt' && !answer.translation) {
      rejected.push({ index: answer.index, title: answer.title, reason: 'citação em outro idioma sem tradução' });
      continue;
    }

    const key = `${paper.doi ?? paper.id}|${hash(quote)}`;
    if (seenKeys.has(key)) {
      rejected.push({ index: answer.index, title: answer.title, reason: 'pergunta já publicada (duplicata)' });
      continue;
    }
    seenKeys.add(key);

    const id = idmap[key] ?? `q-${paper.year ?? run.slice(0, 4)}-${String(++counter).padStart(4, '0')}`;
    idmap[key] = id;

    const question = {
      id,
      title: answer.title,
      quote,
      quote_pt: language === 'pt' ? null : answer.translation,
      language,
      kind: answer.kind,
      topic: answer.topic,
      population: answer.population ?? null,
      constructs: answer.constructs ?? [],
      why_it_matters: answer.why_it_matters,
      what_would_answer: answer.what_would_answer,
      source: {
        doi: paper.doi,
        title: paper.title,
        authors: paper.authors.map((author) => author.name).filter(Boolean),
        year: paper.year,
        venue: paper.venue,
        publisher: paper.publisher,
        url: paper.doi ? `https://doi.org/${paper.doi}` : paper.url,
        type: paper.type,
        country: paper.corresponding_country ?? paper.countries[0] ?? null,
        countries: paper.countries,
        license: paper.license,
        open_access: paper.open_access,
        source_type: paper.source_type,
      },
      status: 'aberta',
      provenance: {
        run,
        model: answers.model,
        review: answers.review,
        confidence: answer.confidence ?? null,
        extracted_at: new Date().toISOString().slice(0, 10),
      },
    };

    await writeFile(join(QUESTIONS_DIR, `${id}.json`), `${JSON.stringify(question, null, 2)}\n`);
    accepted.push(question);
  }

  await writeFile(IDMAP_PATH, `${JSON.stringify(idmap, null, 2)}\n`);

  const report = {
    run,
    validated_at: new Date().toISOString(),
    accepted: accepted.length,
    rejected: rejected.length,
    questions: rejected,
  };
  await writeFile(join(ROOT, 'data', 'runs', `${run}-validation.json`), `${JSON.stringify(report, null, 2)}\n`);

  console.log(`${accepted.length} perguntas publicadas, ${rejected.length} rejeitadas`);
  for (const item of rejected) {
    console.error(`  #${item.index} ${item.title ?? ''} — ${item.reason}`);
  }
  // Com --allow-rejections (usado pelo ciclo automático), as perguntas rejeitadas
  // ficam de fora e aparecem no resumo do PR; o lote segue para revisão humana.
  if (rejected.length > 0 && !process.argv.includes('--allow-rejections')) process.exitCode = 1;
}

const isDirectRun = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isDirectRun) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
