import type { Question } from './types';

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Sobrenome provável a partir do nome completo exibido. */
export function surname(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? name;
}

/** Lista de autores abreviada: "Silva; Souza; Lima". */
export function authorList(authors: string[], max = 3): string {
  if (authors.length === 0) return 'Autoria não informada';
  if (authors.length <= max) return authors.join('; ');
  return `${authors.slice(0, max).join('; ')} e mais ${authors.length - max}`;
}

/** Citação curta: "Silva et al. (2026)". */
export function shortCitation(question: Question): string {
  const authors = question.source.authors;
  const year = question.source.year ?? 's.d.';
  if (authors.length === 0) return `( ${year} )`;
  if (authors.length === 1) return `${surname(authors[0])} (${year})`;
  return `${surname(authors[0])} et al. (${year})`;
}

/** Citação completa em formato de referência. */
export function fullCitation(question: Question): string {
  const { authors, year, title, venue, doi } = question.source;
  const people = authorList(authors, 6);
  const place = venue ? `${venue}.` : '';
  const link = doi ? ` https://doi.org/${doi}` : '';
  return `${people} (${year ?? 's.d.'}). ${title}. ${place}${link}`.replace(/\s+/g, ' ').trim();
}

/** Data por extenso a partir de uma data ISO. */
export function longDate(iso: string | null): string {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

/** Rótulo do período do lote: "novembro de 2026". */
export function runLabel(run: string): string {
  const [year, month] = run.split('-').map(Number);
  if (!year || !month) return run;
  return `${MONTHS[month - 1]} de ${year}`;
}

/** Trunca um texto preservando palavras. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max)}…`;
}
