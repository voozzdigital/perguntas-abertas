/**
 * Etapa 2 do ciclo: extrair frases candidatas dos abstracts.
 *
 * A triagem é deliberadamente conservadora. Ela não decide o que é uma pergunta
 * boa — só reduz o volume para a etapa de leitura pelo modelo.
 *
 * O erro fácil aqui é tratar "ausência de" como sinal de lacuna: em psicologia a
 * expressão quase sempre descreve o conteúdo ("ausência de reconhecimento
 * social"), não o estado do conhecimento. Por isso as pistas são padrões
 * ancorados em substantivos de pesquisa — estudos, evidências, dados, consenso.
 *
 * Uso:
 *   node pipeline/screen.mjs --input data/runs/2026-12-01-candidates.json
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const PT_WORD = '[a-zà-ÿ]+';
const ES_WORD = '[a-zà-ÿ]+';
const EN_WORD = '[a-z]+';

/**
 * Pistas fortes: cada padrão afirma que falta conhecimento. A frase precisa
 * casar com ao menos um deles.
 */
const STRONG_CUES = [
  {
    name: 'ausencia-de-pesquisa-pt',
    re: new RegExp(
      `\\b(aus[eê]ncia|falta|escassez|car[eê]ncia|insufici[eê]ncia|pouc[oa]s?)\\s+(de\\s+|d[ae]\\s+)?(?:${PT_WORD}\\s+){0,4}(estudos?|pesquisas?|investiga[çc][õo]es|evid[eê]ncias?|dados|literatura|conhecimento|consenso|informa[çc][õo]es|publica[çc][õo]es|instrumentos?|medidas?|amostras?|ensaios?|revis[õo]es)\\b`,
      'iu',
    ),
  },
  {
    name: 'ausencia-de-pesquisa-es',
    re: new RegExp(
      `\\b(ausencia|falta|escasez|carencia|insuficiencia|poc[oa]s?)\\s+(de\\s+|del\\s+|de\\s+la\\s+)?(?:${ES_WORD}\\s+){0,4}(estudios|investigaciones|evidencia|datos|literatura|conocimiento|consenso|informaci[oó]n|publicaciones|instrumentos|medidas|muestras|ensayos)\\b`,
      'iu',
    ),
  },
  {
    name: 'ausencia-de-pesquisa-en',
    re: new RegExp(
      `\\b(lack|absence|scarcity|paucity|dearth|shortage|few|little)\\s+(of\\s+)?(?:${EN_WORD}\\s+){0,4}(studies|research|evidence|data|literature|knowledge|consensus|information|publications|instruments|measures|samples|trials)\\b`,
      'iu',
    ),
  },
  {
    name: 'nenhum-estudo',
    re: new RegExp(
      `\\b(no|nenhum|nenhuma|ning[uú]n|ninguna)\\s+(?:${PT_WORD}\\s+){0,2}(estudos?|pesquisas?|estudios|investigaciones|studies|research)\\b`,
      'iu',
    ),
  },
  {
    name: 'desconhecimento',
    re: new RegExp(
      [
        'pouco se sabe', 'n[ãa]o se sabe', 'n[ãa]o se conhece', 'ainda n[ãa]o se',
        'poco se sabe', 'no se sabe', 'a[úu]n no se', 'little is known',
        'remains? (?:still )?(?:unknown|unclear)', '(?:is|are) (?:still )?(?:unknown|unclear)',
        'unknown whether', 'unclear whether', 'n[ãa]o est[áa] claro', 'no est[áa] claro',
        'permanece (?:desconhecid|obscur|pouco estudad)', 'permanecem (?:desconhecid|obscur)',
        'desconhecid[oa]s? (?:se|si|whether)', 'it is (?:still )?(?:unknown|unclear)',
      ].join('|'),
      'iu',
    ),
  },
  {
    name: 'pouco-estudado',
    re: new RegExp(
      [
        'inexplorad', 'negligenciad', 'subestudad', 'understudied', 'under-studied',
        'overlooked', 'neglected', 'unexplored', 'rarely studied',
        'not (?:been )?(?:studied|investigated)', 'has not been investigated',
        'has yet to be', 'scarcely (?:studied|explored)', 'escassamente estudad',
        'desatendid', 'subestudiad', 'no ha sido investigad',
      ].join('|'),
      'iu',
    ),
  },
  {
    name: 'evidencia-conflitante',
    re: new RegExp(
      [
        `\\b(evid[eê]ncia|resultados?|achados|findings|evidence|results|estudios|studies|l iteratura)\\b(?:[^.]{0,60})\\b(conflitantes?|contradit[óo]ri[oa]s?|inconsistentes?|inconclusiv[oa]s?|conflicting|inconsistent|inconclusive|mixed|controvers[^\\s.]*|divergentes?)\\b`,
        `\\b(conflitantes?|contradit[óo]ri[oa]s?|inconsistentes?|inconclusiv[oa]s?|conflicting|inconsistent|inconclusive|mixed findings)\\b(?:[^.]{0,60})\\b(evid[eê]ncia|resultados?|achados|findings|evidence|results)\\b`,
      ].join('|'),
      'iu',
    ),
  },
  {
    name: 'falta-de-consenso',
    re: new RegExp(
      [
        'n[ãa]o h[áa] (?:um )?(?:consenso|acordo)', 'no hay (?:un )?(?:consenso|acuerdo)',
        'there is no (?:clear )?(?:consensus|agreement)', 'sem consenso',
        'lack of (?:a )?(?:consensus|agreement)', 'falta de (?:consenso|acordo)',
      ].join('|'),
      'iu',
    ),
  },
  {
    name: 'pesquisa-necessaria',
    re: new RegExp(
      [
        `\\b(estudos|pesquisas|investiga[çc][õo]es|estudios|investigaciones|studies|research|evid[eê]ncias?)\\b(?:[^.]{0,50})\\b(s[ãa]o (?:necess[áa]ri[oa]s?|urgentes?)|se necesitan|are (?:still )?(?:needed|required|warranted)|is (?:still )?(?:needed|required|warranted))\\b`,
        'futuros estudos', 'futuras pesquisas', 'pesquisas futuras', 'estudos futuros',
        'se necesitan m[áa]s estudios', 'future research', 'further research',
        'future studies', 'further studies', 'additional studies',
      ].join('|'),
      'iu',
    ),
  },
  {
    name: 'instrumento-nao-validado',
    re: new RegExp(
      [
        `\\b(instrumento|escala|question[áa]rio|medida|instrument|scale|questionnaire|measure)\\b(?:[^.]{0,80})\\b(n[ãa]o (?:foi|est[áa]) valid|sem valida[çc][ãa]o|no validado|sin validaci[óo]n|not validated|no validated|without validation|lack of validation)\\b`,
        `\\b(n[ãa]o (?:foi|est[áa]) valid|sem valida[çc][ãa]o|no validado|sin validaci[óo]n|not validated|no validated|lack of valid)\\b(?:[^.]{0,80})\\b(instrumento|escala|question[áa]rio|instrument|scale|questionnaire)\\b`,
      ].join('|'),
      'iu',
    ),
  },
];

/** Pistas fracas: sugerem lacuna mas aparecem em frases descritivas. Somam pontos. */
const WEAK_CUES = [
  /desafi[oa]s?/iu,
  /barreira/iu,
  /barrera/iu,
  /obst[áa]culo/iu,
  /obstaculo/iu,
  /permanece/iu,
  /remains?/iu,
  /challenge/iu,
  /barrier/iu,
  /should be (?:further )?(?:investigated|studied)/iu,
  /needs? to be (?:further )?(?:investigated|studied|explored)/iu,
];

/** Marcadores de população ou contexto. */
const POPULATION = [
  'criança', 'crianca', 'adolescente', 'adulto', 'idoso', 'mulher', 'homem',
  'estudante', 'universitári', 'universitari', 'professor', 'docente', 'paciente',
  'família', 'familia', 'comunidade', 'população', 'populacao', 'gestante',
  'mãe', 'mae', 'pai', 'trabalhador', 'profissional', 'cliente', 'usuário',
  'usuario', 'indígena', 'indigena', 'quilombola', 'rural', 'urbano',
  'niño', 'nino', 'adolescente', 'adulto', 'mayor', 'mujer', 'hombre',
  'estudiante', 'docente', 'paciente', 'familia', 'comunidad', 'población',
  'poblacion', 'trabajador', 'profesional', 'usuario', 'indígena', 'rural',
  'child', 'children', 'adolescent', 'adult', 'older', 'women', 'woman', 'men',
  'student', 'teacher', 'patient', 'family', 'families', 'community',
  'population', 'pregnant', 'mother', 'father', 'worker', 'professional',
  'indigenous', 'rural', 'urban', 'low-income', 'immigrant',
];

/** Marcadores de construto ou desfecho. */
const CONSTRUCT = [
  'ansiedade', 'depressão', 'depressao', 'estresse', 'burnout', 'autoestima',
  'personalidade', 'cognição', 'cognicao', 'memória', 'memoria', 'atenção',
  'atencao', 'linguagem', 'aprendizagem', 'motivação', 'motivacao', 'emoção',
  'emocao', 'empatia', 'resiliência', 'resiliencia', 'tdah', 'autismo',
  'esquizofrenia', 'transtorno', 'terapia', 'psicoterapia', 'intervenção',
  'intervencao', 'avaliação', 'avaliacao', 'escala', 'instrumento', 'validade',
  'confiabilidade', 'prevalência', 'prevalencia', 'incidência', 'incidencia',
  'associação', 'associacao', 'efeito', 'mediação', 'mediacao', 'moderação',
  'moderacao', 'ansiedad', 'depresión', 'depresion', 'estrés', 'estres',
  'autoestima', 'personalidad', 'cognición', 'memoria', 'atención', 'lenguaje',
  'aprendizaje', 'motivación', 'emoción', 'empatía', 'terapia', 'trastorno',
  'evaluación', 'escala', 'instrumento', 'validez', 'prevalencia', 'efecto',
  'anxiety', 'depression', 'stress', 'burnout', 'self-esteem', 'personality',
  'cognition', 'memory', 'attention', 'language', 'learning', 'motivation',
  'emotion', 'empathy', 'resilience', 'adhd', 'autism', 'schizophrenia',
  'disorder', 'therapy', 'psychotherapy', 'intervention', 'assessment', 'scale',
  'instrument', 'validity', 'reliability', 'prevalence', 'association',
  'effect', 'mediation', 'moderation', 'outcome', 'symptom',
];

/** Fórmulas vazias que não dizem o que falta. */
const GENERIC = [
  /^(more|further|future|additional)\s+(research|studies|study|work)\s+(is|are)\s+(needed|required)/iu,
  /^(mais|futuras|novas)\s+(pesquisas?|estudos?)\s+(são|sao|é|e)\s+(necessári|necessari)/iu,
  /^(se necesitan|se requiere[n]?)\s+(más|mas)\s+(estudios|investigación|investigacion)/iu,
  /^(this|the present|our) (study|paper|review|article)\b/iu,
  /^(este|este) (estudio|trabajo|artículo|articulo)\b/iu,
  /^(o presente|este|nosso) (estudo|artigo|trabalho)\b/iu,
];

/** Frases de resultado: descrevem o achado, não a lacuna. */
const FINDING = [
  /^(os resultados|los resultados|the results|resultados|results|hallazgos|findings|achados)\b/iu,
  /^(evidenciou-se|observou-se|verificou-se|constatou-se|se evidenci[óo]|se observ[óo]|se encontr[óo])\b/iu,
  /^(our|the) (findings|data|analys[ei]s)\b/iu,
];

const STOPWORDS = new Set([
  'para', 'pelo', 'pela', 'pelos', 'pelas', 'como', 'mais', 'menos', 'muito',
  'muita', 'muitos', 'muitas', 'pouco', 'pouca', 'poucos', 'poucas', 'ainda',
  'sobre', 'entre', 'desses', 'dessas', 'deste', 'desta', 'neste', 'nesta',
  'esse', 'essa', 'esses', 'essas', 'isso', 'isto', 'aquele', 'aquela',
  'quando', 'onde', 'porque', 'porém', 'porem', 'contudo', 'entretanto',
  'assim', 'também', 'tambem', 'apenas', 'somente', 'durante', 'após', 'apos',
  'antes', 'desde', 'através', 'atraves', 'segundo', 'conforme', 'embora',
  'the', 'and', 'for', 'with', 'that', 'this', 'these', 'those', 'from',
  'have', 'has', 'had', 'been', 'were', 'was', 'are', 'is', 'not', 'but',
  'however', 'although', 'which', 'their', 'there', 'they', 'them', 'than',
  'more', 'most', 'much', 'many', 'some', 'such', 'into', 'over', 'under',
  'between', 'among', 'about', 'after', 'before', 'during', 'only', 'also',
  'para', 'por', 'con', 'sin', 'los', 'las', 'una', 'unos', 'unas', 'del',
  'que', 'como', 'más', 'mas', 'muy', 'poco', 'pocos', 'pocas', 'entre',
  'sobre', 'desde', 'hasta', 'cuando', 'donde', 'porque', 'aunque', 'sin',
  'embargo', 'también', 'tambien', 'solo', 'sólo', 'durante', 'tras',
]);

function normalize(text) {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function fold(text) {
  return normalize(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Divide o abstract em frases, juntando fragmentos curtos ao anterior.
 *
 * @param {string} abstract Texto do abstract.
 * @returns {string[]} Frases.
 */
export function sentences(abstract) {
  const text = normalize(abstract)
    .replace(
      /(Background|Objetivo|Objetivos|Método|Metodo|Métodos|Metodos|Resultados|Conclusões|Conclusoes|Conclusiones|Methods|Results|Conclusions|Resumen|Resumo|Introdução|Introduccion|Introducción)(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇÑ])/g,
      ' $1: ',
    )
    .replace(
      /\s*(Background|Objetivo|Objetivos|Método|Metodo|Métodos|Metodos|Resultados|Conclusões|Conclusoes|Conclusiones|Methods|Results|Conclusions|Resumen|Resumo|Introdução|Introduccion|Introducción)\s*[:：-]\s*/gi,
      ' ',
    );
  const parts = text.split(/(?<=[.!?])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÜÇÑ¡¿"“'(\[])/);

  const merged = [];
  for (const part of parts) {
    const sentence = part.trim();
    if (!sentence) continue;
    if (merged.length > 0 && sentence.length < 45) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${sentence}`;
    } else {
      merged.push(sentence);
    }
  }
  return merged;
}

function countMatches(text, list) {
  const folded = fold(text);
  let count = 0;
  for (const item of list) {
    if (folded.includes(fold(item))) count += 1;
  }
  return count;
}

/**
 * Conta palavras de conteúdo (quatro letras ou mais, fora da lista de paradas).
 *
 * @param {string} text Texto da frase.
 * @returns {number} Quantidade de palavras de conteúdo.
 */
export function contentWords(text) {
  const words = fold(text).match(/[a-z]{4,}/g) ?? [];
  return words.filter((word) => !STOPWORDS.has(word)).length;
}

function detectKind(folded) {
  if (/conflit|contradict|inconsisten|inconclus|mixed (findings|results)|controvers|divergen/.test(folded)) {
    return 'evidencia_conflitante';
  }
  if (/(valid|instrument|escala|scale|questionnaire|measure)/.test(folded) && /(lack|no |not |absenc|ausenc|sem |sin )/.test(folded)) {
    return 'instrumento_nao_validado';
  }
  if (/(efficacy|effectiveness|treatment|therapy|intervention|program|interven|terapia)/.test(folded) && /(unknown|unclear|not (been )?(tested|evaluated)|lack|no evidence|sem evid)/.test(folded)) {
    return 'lacuna_de_intervencao';
  }
  if (/(dados|data|dataset|database)/.test(folded) && /(lack|no |not |unavailable|absenc|ausenc|scarce|missing|escass)/.test(folded)) {
    return 'lacuna_de_dados';
  }
  if (/(mechanism|mediate|moderat|underlying|pathway|mecanismo|mediacao|moderacao)/.test(folded)) {
    return 'mecanismo_desconhecido';
  }
  if (/limit|bias|sample size|measurement|methodolog|amostra pequena|tamanho da amostra/.test(folded)) {
    return 'lacuna_metodologica';
  }
  if (/(future|further|next step|needed|should be investigated|futuros|futuras)/.test(folded)) {
    return 'proximo_passo';
  }
  if (/(consensus|consenso|agreement|acordo)/.test(folded)) {
    return 'falta_de_consenso';
  }
  return 'populacao_nao_estudada';
}

function isGeneric(sentence) {
  return GENERIC.some((pattern) => pattern.test(sentence.trim()));
}

function isFinding(sentence, hasConflictCue) {
  if (hasConflictCue) return false;
  return FINDING.some((pattern) => pattern.test(sentence.trim()));
}

/**
 * Frases que falam do artigo e não do problema: objetivo, método ou resultado
 * numérico.
 *
 * @param {string} folded Frase em minúsculas e sem acentos.
 * @returns {boolean} Verdadeiro quando a frase descreve o próprio trabalho.
 */
function describesThePaper(folded) {
  return (
    /^(this|the present|our) (study|paper|review|article)\b/.test(folded) ||
    /^(este|o presente|el presente|el actual) (estudo|trabalho|artigo|estudio|trabajo|articulo)\b/.test(folded) ||
    /(teve|tem|t[eê]m|tuvo|tiene)\s+como\s+objetivo/.test(folded) ||
    /\b(aims?|objective|purpose)\s+(of|to)\b/.test(folded) ||
    /\b(participaram|participaron|were recruited|foram entrevistad|foram aplicad|data were collected|os dados foram coletad|la muestra estuvo)\b/.test(folded) ||
    /\d+(\.\d+)?\s?%|\bn\s?=\s?\d|\bp\s?[<=>]\s?0?\.\d/.test(folded)
  );
}

/**
 * Pontua uma frase candidata.
 *
 * @param {string} sentence Frase do abstract.
 * @param {number} [position] Posição relativa da frase no abstract (0 a 1).
 * @returns {{score: number, reasons: string[], kind: string, stage: string} | null} Pontuação, ou `null` quando descartada.
 */
export function scoreSentence(sentence, position = 0.5) {
  const folded = fold(sentence);
  if (sentence.length < 90 || sentence.length > 520) return null;
  if (isGeneric(sentence)) return null;
  if (describesThePaper(folded)) return null;

  const strongMatches = STRONG_CUES.filter((cue) => cue.re.test(sentence)).map((cue) => cue.name);
  if (strongMatches.length === 0) return null;

  const hasConflictCue = strongMatches.includes('evidencia-conflitante');
  if (isFinding(sentence, hasConflictCue)) return null;

  const reasons = [`pista:${strongMatches[0]}`];
  let score = strongMatches.length >= 2 ? 5 : 3;

  const weakHits = WEAK_CUES.filter((re) => re.test(sentence)).length;
  if (weakHits > 0) {
    score += Math.min(weakHits, 2);
    reasons.push(`fraca:${weakHits}`);
  }

  const words = contentWords(sentence);
  if (words < 7) return null;
  score += words >= 11 ? 2 : 1;
  reasons.push(`palavras:${words}`);

  const populationHits = countMatches(sentence, POPULATION);
  if (populationHits > 0) {
    score += 2;
    reasons.push('populacao');
  }

  const constructHits = countMatches(sentence, CONSTRUCT);
  if (constructHits > 0) {
    score += 1;
    reasons.push('construto');
  }

  if (!populationHits && !constructHits) score -= 2;
  if (position >= 0.7) score += 1;

  return {
    score,
    reasons,
    kind: detectKind(folded),
    stage: /future|further|futuros|futuras|pesquisas futuras|estudos futuros|próximo|proximo|next step|should be investigated/.test(folded)
      ? 'left_open'
      : 'stated',
  };
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] ?? fallback;
}

async function main() {
  const input = arg('input', null);
  if (!input) {
    console.error('Uso: node pipeline/screen.mjs --input data/runs/<data>-candidates.json');
    process.exitCode = 1;
    return;
  }

  const batch = JSON.parse(await readFile(input, 'utf8'));
  const candidates = [];
  const seen = new Set();
  let scannedPapers = 0;
  let scannedSentences = 0;

  for (const paper of batch.papers) {
    if (!paper.abstract || paper.abstract.length < 400) continue;
    scannedPapers += 1;

    const parts = sentences(paper.abstract);
    scannedSentences += parts.length;

    parts.forEach((sentence, index) => {
      const scored = scoreSentence(sentence, (index + 1) / parts.length);
      if (!scored) return;

      const key = fold(sentence).replace(/[^a-z0-9]+/g, ' ').trim();
      if (seen.has(key)) return;
      seen.add(key);

      candidates.push({
        paper_id: paper.id,
        doi: paper.doi,
        title: paper.title,
        venue: paper.venue,
        year: paper.year,
        language: paper.language,
        source_type: paper.source_type,
        sentence,
        position: index + 1,
        total_sentences: parts.length,
        kind: scored.kind,
        stage: scored.stage,
        score: scored.score,
        reasons: scored.reasons,
      });
    });
  }

  candidates.sort((a, b) => b.score - a.score || (b.year ?? 0) - (a.year ?? 0));

  const run = batch.run;
  const outputPath = join(ROOT, 'data', 'runs', `${run}-shortlist.json`);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(
    outputPath,
    `${JSON.stringify(
      {
        run,
        generated_at: new Date().toISOString(),
        stats: {
          papers_in_batch: batch.papers.length,
          papers_with_abstract: scannedPapers,
          sentences_scanned: scannedSentences,
          candidates: candidates.length,
        },
        candidates,
      },
      null,
      2,
    )}\n`,
  );

  console.log(`${candidates.length} frases candidatas de ${scannedPapers} abstracts (${scannedSentences} frases lidas)`);
  console.log(`  → ${outputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
