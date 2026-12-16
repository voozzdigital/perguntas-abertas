/**
 * Etapa 3 do ciclo: transformar frases candidatas em perguntas.
 *
 * Há dois modos, e o resultado dos dois passa pelo mesmo validador:
 *
 *   --pack  grava um pacote de leitura (Markdown) para um agente ou uma pessoa
 *           preencher. É o modo usado quando a extração roda dentro de um agente
 *           já existente, sem chamar uma API à parte.
 *   --api   chama a API de um modelo e grava o JSON no mesmo formato que o
 *           modo --pack espera. O provedor padrão é o Claude (Anthropic), com
 *           `ANTHROPIC_API_KEY`; o DeepSeek continua disponível com
 *           `EXTRACT_PROVIDER=deepseek` e `DEEPSEEK_API_KEY`.
 *
 * Uso:
 *   node pipeline/extract.mjs --pack data/runs/2026-12-01-pack.md
 *   node pipeline/extract.mjs --api --out data/runs/2026-12-01-extracted.json
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAPERS_PER_REQUEST = Number(process.env.EXTRACT_BATCH || 8);

/**
 * Provedor da extração. Sem `EXTRACT_PROVIDER`, usa o Claude se houver
 * `ANTHROPIC_API_KEY` e cai para o DeepSeek se só houver `DEEPSEEK_API_KEY`.
 */
export function resolveProvider(env = process.env) {
  const explicit = env.EXTRACT_PROVIDER?.trim().toLowerCase();
  if (explicit === 'anthropic' || explicit === 'claude') return 'anthropic';
  if (explicit === 'deepseek') return 'deepseek';
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.DEEPSEEK_API_KEY) return 'deepseek';
  return null;
}

const PROVIDERS = {
  anthropic: {
    keyName: 'ANTHROPIC_API_KEY',
    url: process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com',
    model: 'claude-sonnet-5-5',
  },
  deepseek: {
    keyName: 'DEEPSEEK_API_KEY',
    url: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    model: 'deepseek-chat',
  },
};

const PROVIDER = resolveProvider() ?? 'anthropic';
const MODEL = process.env.EXTRACT_MODEL || PROVIDERS[PROVIDER].model;

const KINDS = [
  'evidencia_conflitante', 'populacao_nao_estudada', 'fenomeno_pouco_estudado',
  'mecanismo_desconhecido', 'instrumento_nao_validado', 'lacuna_de_intervencao',
  'lacuna_de_dados', 'lacuna_metodologica', 'falta_de_consenso', 'proximo_passo',
];

const TOPICS = [
  'psicologia-clinica', 'saude-mental', 'psicologia-do-desenvolvimento',
  'psicologia-educacional', 'psicologia-social', 'psicologia-organizacional',
  'neuropsicologia', 'psicometria', 'saude-publica',
];

const INSTRUCTIONS = `Você é pesquisador de psicologia e organiza um acervo de lacunas declaradas pela literatura da América Latina.

Para cada frase candidata, decida se ela é uma pergunta de pesquisa publicável.

Regras:
1. Só aceite a frase se ela declarar, por si, algo que não se sabe, não se estudou, é contraditório ou falta medir. Descarte frases que apenas descrevem o tema ("desafios da prática clínica") ou relatam um resultado.
2. A citação deve ser copiada exatamente como está na frase candidata. Não parafraseie, não corrija, não traduza.
3. O título deve ser uma pergunta curta em português (até 90 caracteres), específica: diga o construto e a população ou o contexto.
4. "por_que_importa" deve ter no máximo duas frases e explicar a consequência prática da lacuna.
5. "o_que_responderia" deve dizer que tipo de estudo ou resultado fecharia a lacuna.
6. Se a citação não estiver em português, escreva "translation" em português, fiel à frase. Se estiver, use null.
7. Se a frase for genérica, vaga ou não declarar lacuna, não a inclua.
8. Escopo: a lacuna precisa envolver, de alguma forma, a psicologia. Artigos de educação, saúde, direito ou tecnologia entram quando a lacuna toca um processo ou construto psicológico (aprendizagem, cognição, motivação, engajamento, desenvolvimento, emoções, comportamento, saúde mental, transtornos do neurodesenvolvimento, avaliação psicológica, atuação do psicólogo). Descarte só o que não envolve psicologia de nenhuma forma: pedagogia ou didática sem dimensão psicológica, currículo, gestão escolar, técnica de ensino de enfermagem ou de outra profissão, engenharia, dados jurídico-administrativos.
9. No máximo duas perguntas por artigo.

Responda apenas com JSON, no formato:
{"questions":[{"index":12,"quote":"...","title":"...","kind":"...","topic":"...","population":"...","constructs":["..."],"why_it_matters":"...","what_would_answer":"...","translation":null,"confidence":0.8}]}

Valores aceitos em "kind": ${KINDS.join(', ')}.
Valores aceitos em "topic": ${TOPICS.join(', ')}.
"index" é o número entre colchetes da frase candidata.`;

function has(args, name) {
  return args.includes(`--${name}`);
}

function optionValue(args, name) {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return null;
  const value = args[index + 1];
  return value && !value.startsWith('--') ? value : null;
}

/** Abstracts do lote, para que o modelo leia o contexto da frase. */
const abstracts = new Map();

/** Agrupa as candidatas por artigo, preservando o índice de cada frase. */
function groupByPaper(shortlist) {
  const map = new Map();
  for (const candidate of shortlist.candidates) {
    if (!map.has(candidate.paper_id)) {
      map.set(candidate.paper_id, { paper: candidate, candidates: [] });
    }
    map.get(candidate.paper_id).candidates.push(candidate);
  }
  return [...map.values()];
}

/** Índice global (1-based) de cada candidata, igual ao usado pelo validador. */
function candidateIndex(shortlist, candidate) {
  return shortlist.candidates.indexOf(candidate) + 1;
}

function packSection(group, shortlist) {
  const { paper, candidates } = group;
  const abstract = abstracts.get(paper.paper_id) ?? '';
  const lines = [
    `## Artigo: ${paper.title}`,
    `Veículo: ${paper.venue ?? '—'} (${paper.year ?? 's.d.'}) · ${paper.language ?? '—'} · ${paper.source_type}`,
    '',
    `Abstract: ${abstract.slice(0, 2400)}`,
    '',
    'Frases candidatas:',
  ];

  for (const candidate of candidates) {
    lines.push(`[${candidateIndex(shortlist, candidate)}] ${candidate.sentence}`);
  }

  return lines.join('\n');
}

function buildMessages(groups, shortlist) {
  const body = groups.map((group) => packSection(group, shortlist)).join('\n\n');
  return [
    { role: 'system', content: INSTRUCTIONS },
    { role: 'user', content: `Frases candidatas do lote de ${shortlist.run}:\n\n${body}` },
  ];
}

/**
 * Esquema da resposta. No Claude ele é imposto pela própria API (saída
 * estruturada), então o JSON sempre chega bem formado e com tipos e temas da
 * taxonomia. A conferência da citação continua no validador.
 */
const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' },
          quote: { type: 'string' },
          title: { type: 'string' },
          kind: { type: 'string', enum: KINDS },
          topic: { type: 'string', enum: TOPICS },
          population: { type: 'string' },
          constructs: { type: 'array', items: { type: 'string' } },
          why_it_matters: { type: 'string' },
          what_would_answer: { type: 'string' },
          translation: { type: ['string', 'null'] },
          confidence: { type: 'number' },
        },
        required: [
          'index', 'quote', 'title', 'kind', 'topic', 'population', 'constructs',
          'why_it_matters', 'what_would_answer', 'translation', 'confidence',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
};

/**
 * Chama a Messages API do Claude com saída estruturada.
 *
 * @param {Array<{role: string, content: string}>} messages Mensagens (a primeira é o sistema).
 * @param {string} apiKey Chave da API.
 * @returns {Promise<{parsed: any, usage: {prompt_tokens: number, completion_tokens: number}}>}
 */
async function callClaude(messages, apiKey) {
  const [system, ...rest] = messages;
  const response = await fetch(`${PROVIDERS.anthropic.url}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': process.env.ANTHROPIC_VERSION || '2026-10-21',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: Number(process.env.EXTRACT_MAX_TOKENS || 8000),
      system: system.content,
      messages: rest,
      output_config: { format: { type: 'json_schema', schema: RESPONSE_SCHEMA } },
    }),
    signal: AbortSignal.timeout(300_000),
  });

  if (!response.ok) {
    throw new Error(`API do Claude respondeu ${response.status}: ${await response.text()}`);
  }

  const data = await response.json();
  if (data.stop_reason === 'max_tokens') {
    throw new Error('Resposta cortada por max_tokens: reduza EXTRACT_BATCH ou aumente EXTRACT_MAX_TOKENS.');
  }
  if (data.stop_reason === 'refusal') {
    throw new Error('O modelo recusou o lote; nada foi gravado.');
  }

  const text = (data.content ?? []).find((block) => block.type === 'text')?.text ?? '{}';
  return {
    parsed: JSON.parse(text),
    usage: {
      prompt_tokens: data.usage?.input_tokens ?? 0,
      completion_tokens: data.usage?.output_tokens ?? 0,
    },
  };
}

/** Chama a API do provedor escolhido e devolve o JSON analisado. */
async function callModel(messages, apiKey) {
  return PROVIDER === 'anthropic' ? callClaude(messages, apiKey) : callDeepSeek(messages, apiKey);
}

/**
 * Chama a API de chat do DeepSeek (compatível com OpenAI) e devolve o JSON analisado.
 *
 * @param {Array<{role: string, content: string}>} messages Mensagens.
 * @param {string} apiKey Chave da API.
 * @returns {Promise<any>} Resposta analisada.
 */
async function callDeepSeek(messages, apiKey) {
  const response = await fetch(`${PROVIDERS.deepseek.url}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: 0.2,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(180_000),
  });

  if (!response.ok) {
    throw new Error(`API respondeu ${response.status}: ${await response.text()}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content ?? '{}';
  return { parsed: JSON.parse(content), usage: data.usage };
}

async function main() {
  const input = optionValue(process.argv, 'input');
  if (!input) {
    console.error('Uso: node pipeline/extract.mjs --input <shortlist.json> [--pack <saida.md> | --api --out <saida.json>]');
    process.exitCode = 1;
    return;
  }

  const shortlist = JSON.parse(await readFile(input, 'utf8'));
  const groups = groupByPaper(shortlist);

  const batchPath = join(ROOT, 'data', 'runs', `${shortlist.run}-candidates.json`);
  const batch = JSON.parse(await readFile(batchPath, 'utf8').catch(() => '{"papers":[]}'));
  abstracts.clear();
  for (const paper of batch.papers) abstracts.set(paper.id, paper.abstract ?? '');

  if (has(process.argv, 'pack')) {
    const output = optionValue(process.argv, 'pack') ?? join(ROOT, 'data', 'runs', `${shortlist.run}-pack.md`);
    const parts = [
      `# Pacote de extração — lote ${shortlist.run}`,
      '',
      `Artigos: ${groups.length}. Frases candidatas: ${shortlist.candidates.length}.`,
      '',
      'Preencha `data/runs/<lote>-extracted.json` no formato descrito no topo de',
      '`pipeline/extract.mjs` e rode `node pipeline/validate.mjs --answers <arquivo>`.',
      '',
      '---',
      '',
      ...groups.flatMap((group) => [packSection(group, shortlist), '']),
    ];
    await writeFile(output, `${parts.join('\n')}\n`);
    console.log(`Pacote de leitura gravado em ${output}`);
    return;
  }

  if (has(process.argv, 'api')) {
    const { keyName } = PROVIDERS[PROVIDER];
    const apiKey = process.env[keyName];
    if (!apiKey) {
      console.error(`${keyName} não configurada.`);
      process.exitCode = 1;
      return;
    }
    console.log(`  provedor: ${PROVIDER} · modelo: ${MODEL}`);

    const output = optionValue(process.argv, 'out') ?? join(ROOT, 'data', 'runs', `${shortlist.run}-extracted.json`);
    const questions = [];
    let promptTokens = 0;
    let completionTokens = 0;

    for (let start = 0; start < groups.length; start += PAPERS_PER_REQUEST) {
      const batch = groups.slice(start, start + PAPERS_PER_REQUEST);
      const messages = buildMessages(batch, shortlist);
      const { parsed, usage } = await callModel(messages, apiKey);
      promptTokens += usage?.prompt_tokens ?? 0;
      completionTokens += usage?.completion_tokens ?? 0;
      questions.push(...(parsed.questions ?? []));
      process.stdout.write(`\r  artigos ${Math.min(start + batch.length, groups.length)}/${groups.length}`);
    }
    process.stdout.write('\n');

    const payload = {
      run: shortlist.run,
      model: MODEL,
      review: 'manual',
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
      questions,
    };
    await writeFile(output, `${JSON.stringify(payload, null, 2)}\n`);
    console.log(`${questions.length} perguntas extraídas → ${output}`);
    console.log(`  tokens: ${promptTokens} de entrada, ${completionTokens} de saída`);
    return;
  }

  console.error('Escolha --pack ou --api.');
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
