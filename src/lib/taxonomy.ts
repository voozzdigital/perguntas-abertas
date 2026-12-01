import type { Kind, Topic } from './types';

/** Rótulos e descrições dos tipos de lacuna. */
export const KINDS: Record<Kind, { label: string; description: string }> = {
  evidencia_conflitante: {
    label: 'Evidência conflitante',
    description: 'Os estudos existem, mas discordam entre si.',
  },
  populacao_nao_estudada: {
    label: 'População não estudada',
    description: 'A pesquisa existe, mas não cobre este grupo ou contexto.',
  },
  fenomeno_pouco_estudado: {
    label: 'Fenômeno pouco estudado',
    description: 'O tema foi pouco investigado, e o próprio artigo reconhece isso.',
  },
  mecanismo_desconhecido: {
    label: 'Mecanismo desconhecido',
    description: 'Sabe-se que há uma relação, mas não como ou por quê.',
  },
  instrumento_nao_validado: {
    label: 'Instrumento não validado',
    description: 'Falta uma medida adequada ao idioma ou à população.',
  },
  lacuna_de_intervencao: {
    label: 'Eficácia de intervenção desconhecida',
    description: 'A intervenção é usada, mas nunca foi testada como deveria.',
  },
  lacuna_de_dados: {
    label: 'Dados indisponíveis',
    description: 'As informações necessárias não são coletadas ou publicadas.',
  },
  lacuna_metodologica: {
    label: 'Limite metodológico',
    description: 'O desenho dos estudos disponíveis não permite responder.',
  },
  falta_de_consenso: {
    label: 'Falta de consenso',
    description: 'Definições ou critérios divergem entre grupos de pesquisa.',
  },
  proximo_passo: {
    label: 'Próximo passo',
    description: 'O artigo indica explicitamente o que falta fazer.',
  },
};

/** Rótulos dos temas. */
export const TOPICS: Record<Topic, string> = {
  'psicologia-clinica': 'Psicologia clínica',
  'saude-mental': 'Saúde mental',
  'psicologia-do-desenvolvimento': 'Desenvolvimento',
  'psicologia-educacional': 'Psicologia educacional',
  'psicologia-social': 'Psicologia social',
  'psicologia-organizacional': 'Psicologia organizacional',
  neuropsicologia: 'Neuropsicologia',
  psicometria: 'Psicometria',
  'saude-publica': 'Saúde pública',
};

/** Códigos de país usados no acervo. */
export const COUNTRIES: Record<string, string> = {
  AR: 'Argentina',
  BO: 'Bolívia',
  BR: 'Brasil',
  CL: 'Chile',
  CO: 'Colômbia',
  CR: 'Costa Rica',
  CU: 'Cuba',
  DO: 'República Dominicana',
  EC: 'Equador',
  GT: 'Guatemala',
  HN: 'Honduras',
  MX: 'México',
  NI: 'Nicarágua',
  PA: 'Panamá',
  PE: 'Peru',
  PY: 'Paraguai',
  SV: 'El Salvador',
  UY: 'Uruguai',
  VE: 'Venezuela',
};

/** Nome do país a partir do código. */
export function countryName(code: string | null): string {
  if (!code) return '—';
  return COUNTRIES[code] ?? code;
}
