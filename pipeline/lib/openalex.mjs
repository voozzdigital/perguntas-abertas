/**
 * Leitura do OpenAlex para o recorte do projeto: psicologia feita na América
 * Latina, com abstract disponível.
 *
 * O OpenAlex entrega o abstract como índice invertido (`{ palavra: [posições] }`)
 * por restrição de direitos autorais. Reconstruímos o texto para poder citar
 * frases literais e para que o validador confira se a citação existe mesmo.
 */

import { getJson } from './net.mjs';

const API = 'https://api.openalex.org/works';

/** Países considerados na América Latina. */
export const LATAM = [
  'AR', 'BO', 'BR', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'GT',
  'HN', 'MX', 'NI', 'PA', 'PE', 'PY', 'SV', 'UY', 'VE',
];

const FIELD_PSYCHOLOGY = 'fields/32';
const TYPES = 'article|review|preprint';

/**
 * Reconstrói o abstract a partir do índice invertido.
 *
 * @param {Record<string, number[]> | null | undefined} index Índice do OpenAlex.
 * @returns {string} Texto corrido, ou string vazia.
 */
export function abstractFromIndex(index) {
  if (!index) return '';
  const slots = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions) slots[position] = word;
  }
  return slots.filter(Boolean).join(' ');
}

function firstAuthorCountry(authorships) {
  for (const authorship of authorships ?? []) {
    const countries = authorship.countries ?? [];
    if (countries.length > 0) return countries[0];
  }
  return null;
}

/**
 * Normaliza um trabalho do OpenAlex no formato interno do pipeline.
 *
 * @param {any} work Registro bruto da API.
 * @returns {object} Trabalho normalizado.
 */
export function normalizeWork(work) {
  const location = work.primary_location ?? {};
  const source = location.source ?? {};
  const authorships = work.authorships ?? [];

  return {
    id: work.id.replace('https://openalex.org/', ''),
    doi: work.doi ? work.doi.replace('https://doi.org/', '') : null,
    title: (work.title ?? work.display_name ?? '').trim(),
    abstract: abstractFromIndex(work.abstract_inverted_index).trim(),
    language: work.language ?? null,
    type: work.type ?? 'article',
    year: work.publication_year ?? null,
    publication_date: work.publication_date ?? null,
    venue: source.display_name ?? null,
    publisher: source.host_organization_name ?? null,
    url: location.landing_page_url ?? (work.doi ?? null),
    pdf_url: location.pdf_url ?? null,
    open_access: Boolean(work.open_access?.is_oa),
    license: location.license ?? null,
    countries: [...new Set(authorships.flatMap((a) => a.countries ?? []))],
    authors: authorships.map((authorship) => ({
      name: authorship.author?.display_name ?? authorship.raw_author_name ?? '',
      country: (authorship.countries ?? [])[0] ?? null,
      institutions: (authorship.institutions ?? []).map((i) => i.display_name).filter(Boolean),
    })),
    corresponding_country:
      authorships.find((a) => a.is_corresponding)?.countries?.[0] ??
      firstAuthorCountry(authorships),
    source_type: work.type === 'preprint' ? 'preprint' : 'periodico',
  };
}

function buildUrl({ fromDate, toDate, page, perPage, mailto, apiKey }) {
  const filters = [
    `primary_topic.field.id:${FIELD_PSYCHOLOGY}`,
    'has_abstract:true',
    'is_retracted:false',
    `type:${TYPES}`,
    `from_publication_date:${fromDate}`,
    `to_publication_date:${toDate}`,
    `authorships.institutions.country_code:${LATAM.join('|')}`,
  ].join(',');

  const params = new URLSearchParams({
    filter: filters,
    'per-page': String(perPage),
    page: String(page),
    select: [
      'id', 'doi', 'title', 'display_name', 'language', 'type',
      'publication_year', 'publication_date', 'abstract_inverted_index',
      'primary_location', 'authorships', 'open_access',
    ].join(','),
  });
  if (mailto) params.set('mailto', mailto);
  if (apiKey) params.set('api_key', apiKey);

  return `${API}?${params.toString()}`;
}

/**
 * Percorre todas as páginas do recorte e devolve os trabalhos normalizados.
 *
 * Usa paginação por `page` porque o cursor do OpenAlex passou a exigir chave de
 * API. Uma chave gratuita, quando configurada em `OPENALEX_API_KEY`, amplia o
 * orçamento diário e é repassada em cada requisição.
 *
 * @param {object} options `fromDate`, `toDate`, `mailto`, `perPage` e `maxWorks`.
 * @param {(progress: {page: number, fetched: number, total: number}) => void} [onPage]
 * @returns {Promise<object[]>} Trabalhos normalizados.
 */
export async function fetchWorks(options, onPage) {
  const perPage = options.perPage ?? 200;
  const maxWorks = options.maxWorks ?? Infinity;
  const apiKey = process.env.OPENALEX_API_KEY ?? '';
  const collected = [];

  let page = 0;
  let total = 0;

  while (page * perPage < maxWorks) {
    page += 1;
    const data = await getJson(buildUrl({ ...options, page, perPage, apiKey }));
    total = data.meta?.count ?? total;

    const results = data.results ?? [];
    for (const work of results) {
      collected.push(normalizeWork(work));
      if (collected.length >= maxWorks) break;
    }

    onPage?.({ page, fetched: collected.length, total });

    if (results.length < perPage || collected.length >= total) break;
    if (page * perPage >= 10_000) {
      console.warn('\n  aviso: o OpenAlex limita a paginação por offset a 10.000 resultados;');
      console.warn('  use --from/--to para um intervalo menor ou configure OPENALEX_API_KEY.');
      break;
    }
  }

  return collected;
}
