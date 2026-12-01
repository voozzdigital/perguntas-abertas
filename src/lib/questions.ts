import type { Question } from './types';

/**
 * Carrega o acervo no momento do build.
 *
 * Cada pergunta é um arquivo JSON independente em `data/questions/`, o que
 * mantém o histórico do git legível: um lote novo acrescenta arquivos em vez de
 * reescrever um único arquivo grande.
 */
const modules = import.meta.glob<{ default: Question }>('../../data/questions/*.json', {
  eager: true,
});

function byNewest(a: Question, b: Question): number {
  const runOrder = b.provenance.run.localeCompare(a.provenance.run);
  return runOrder !== 0 ? runOrder : b.id.localeCompare(a.id);
}

/** Todas as perguntas publicadas, das mais recentes para as mais antigas. */
export const questions: Question[] = Object.values(modules)
  .map((module) => module.default)
  .sort(byNewest);

/** Busca uma pergunta pelo identificador. */
export function getQuestion(id: string): Question | undefined {
  return questions.find((question) => question.id === id);
}

/** Números exibidos na página inicial. */
export const stats = {
  questions: questions.length,
  articles: new Set(questions.map((question) => question.source.doi ?? question.id)).size,
  venues: new Set(questions.map((question) => question.source.venue).filter(Boolean)).size,
  countries: new Set(
    questions.flatMap((question) => question.source.countries).filter(Boolean),
  ).size,
  topics: new Set(questions.map((question) => question.topic)).size,
  openAccess: questions.filter((question) => question.source.open_access).length,
};

/** Perguntas do mesmo tema, exceto a atual. */
export function related(question: Question, limit = 3): Question[] {
  const sameTopic = questions.filter(
    (candidate) => candidate.topic === question.topic && candidate.id !== question.id,
  );
  const others = questions.filter(
    (candidate) => candidate.topic !== question.topic && candidate.id !== question.id,
  );
  return [...sameTopic, ...others].slice(0, limit);
}
