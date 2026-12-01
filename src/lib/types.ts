/** Tipos do acervo publicado. Cada pergunta é um arquivo JSON em `data/questions/`. */

export type Kind =
  | 'evidencia_conflitante'
  | 'populacao_nao_estudada'
  | 'fenomeno_pouco_estudado'
  | 'mecanismo_desconhecido'
  | 'instrumento_nao_validado'
  | 'lacuna_de_intervencao'
  | 'lacuna_de_dados'
  | 'lacuna_metodologica'
  | 'falta_de_consenso'
  | 'proximo_passo';

export type Topic =
  | 'psicologia-clinica'
  | 'saude-mental'
  | 'psicologia-do-desenvolvimento'
  | 'psicologia-educacional'
  | 'psicologia-social'
  | 'psicologia-organizacional'
  | 'neuropsicologia'
  | 'psicometria'
  | 'saude-publica';

export interface QuestionSource {
  doi: string | null;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  publisher: string | null;
  url: string | null;
  type: string;
  country: string | null;
  countries: string[];
  license: string | null;
  open_access: boolean;
  source_type: string;
}

export interface QuestionProvenance {
  run: string;
  model: string;
  review: string;
  confidence: number | null;
  extracted_at: string;
}

export interface Question {
  id: string;
  title: string;
  quote: string;
  quote_pt: string | null;
  language: string;
  kind: Kind;
  topic: Topic;
  population: string | null;
  constructs: string[];
  why_it_matters: string;
  what_would_answer: string;
  source: QuestionSource;
  status: 'aberta' | 'em_andamento' | 'respondida';
  provenance: QuestionProvenance;
}
