// Dados de referência compartilhados entre o seed (dev) e o db:seed-reference (produção), para os dois nunca divergirem.
export const DEFAULT_NETWORK_NAME = 'Rede de Ensino';

export interface BnccCompetencySeed {
  code: string;
  description: string;
  experienceField: string;
}

// Amostra por Campo de Experiência, não o codebook oficial completo.
export const BNCC_COMPETENCIES_SEED: BnccCompetencySeed[] = [
  {
    code: 'EI-EO-01',
    description: 'Conviver com crianças e adultos em pequenos e grandes grupos',
    experienceField: 'O eu, o outro e o nós',
  },
  {
    code: 'EI-CG-01',
    description:
      'Explorar o próprio corpo em brincadeiras que envolvam variados movimentos',
    experienceField: 'Corpo, gestos e movimentos',
  },
  {
    code: 'EI-TS-01',
    description:
      'Explorar sons produzidos com o próprio corpo e com objetos do ambiente',
    experienceField: 'Traços, sons, cores e formas',
  },
  {
    code: 'EI-EF-01',
    description:
      'Dialogar com crianças e adultos, expressando desejos, necessidades e opiniões',
    experienceField: 'Escuta, fala, pensamento e imaginação',
  },
  {
    code: 'EI-ET-01',
    description:
      'Explorar e descrever semelhanças e diferenças entre objetos e materiais',
    experienceField: 'Espaços, tempos, quantidades, relações e transformações',
  },
];
