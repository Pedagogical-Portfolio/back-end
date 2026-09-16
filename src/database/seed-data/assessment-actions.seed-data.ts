// Instrumento de avaliação por Campo de Experiência (BNCC) — transcrito
// LITERALMENTE do relatório oficial impresso usado pela secretaria de
// referência. Nenhum texto aqui foi parafraseado, resumido ou corrigido:
// eles são reproduzidos no documento gerado exatamente como estão.
//
// Isto é DADO DE REFERÊNCIA (seed), não conteúdo de tela: a tela de
// preenchimento e o relatório leem o catálogo do banco, então outra
// secretaria pode ter um instrumento diferente sem que uma linha de código
// mude.
//
// `displayOrder` é global no instrumento (1..N) — reproduz a sequência do
// papel, com os campos de experiência caindo em blocos consecutivos na
// ordem oficial da BNCC (O eu / Corpo / Traços / Escuta / Espaços).

export interface AssessmentActionSeed {
  experienceField: string;
  text: string;
}

// Nomes dos campos idênticos aos já usados em `bnccCompetencies`, para os
// dois catálogos falarem o mesmo vocabulário.
const FIELD_EU_OUTRO_NOS = 'O eu, o outro e o nós';
const FIELD_CORPO = 'Corpo, gestos e movimentos';
const FIELD_TRACOS = 'Traços, sons, cores e formas';
const FIELD_ESCUTA = 'Escuta, fala, pensamento e imaginação';
const FIELD_ESPACOS = 'Espaços, tempos, quantidades, relações e transformações';

export const ASSESSMENT_ACTIONS_SEED: AssessmentActionSeed[] = [
  // --- CAMPO DE EXPERIÊNCIA: "O EU, O OUTRO E O NÓS" ---
  {
    experienceField: FIELD_EU_OUTRO_NOS,
    text: 'DEMONSTRA EMPATIA PELOS OUTROS, PERCEBENDO QUE AS PESSOAS TÊM DIFERENTES SENTIMENTOS, NECESSIDADES E MANEIRAS DE PENSAR E AGIR.',
  },
  {
    experienceField: FIELD_EU_OUTRO_NOS,
    text: 'AGE DE MANEIRA INDEPENDENTE, COM CONFIANÇA EM SUAS CAPACIDADES, RECONHECENDO SUAS CONQUISTAS E LIMITAÇÕES.',
  },
  {
    experienceField: FIELD_EU_OUTRO_NOS,
    text: 'AMPLIA AS RELAÇÕES INTERPESSOAIS, DESENVOLVENDO ATITUDES DE PARTICIPAÇÃO E COOPERAÇÃO.',
  },
  {
    experienceField: FIELD_EU_OUTRO_NOS,
    text: 'COMUNICA-SE COM OS COLEGAS E OS ADULTOS, BUSCANDO COMPREENDÊ-LOS E FAZENDO-SE COMPREENDER.',
  },
  {
    experienceField: FIELD_EU_OUTRO_NOS,
    text: 'USA ESTRATÉGIAS PAUTADAS NO RESPEITO MÚTUO PARA LIDAR COM CONFLITOS NAS INTERAÇÕES COM CRIANÇAS E ADULTOS.',
  },

  // --- CAMPO DE EXPERIÊNCIA: "CORPO, GESTOS E MOVIMENTOS" ---
  {
    experienceField: FIELD_CORPO,
    text: 'CRIA COM O CORPO FORMAS DIVERSIFICADAS DE EXPRESSÃO DE SENTIMENTOS, SENSAÇÕES E EMOÇÕES, TANTO NAS SITUAÇÕES DO COTIDIANO QUANTO EM BRINCADEIRAS, DANÇA, TEATRO, MÚSICA.',
  },
  {
    experienceField: FIELD_CORPO,
    text: 'DEMONSTRA CONTROLE E ADEQUAÇÃO DO USO DE SEU CORPO EM BRINCADEIRAS E JOGOS, ESCUTA E RECONTO DE HISTÓRIAS, ATIVIDADES ARTÍSTICAS ENTRE OUTRAS POSSIBILIDADES.',
  },
  {
    experienceField: FIELD_CORPO,
    text: 'CRIA MOVIMENTOS, GESTOS, OLHARES E MÍMICAS EM BRINCADEIRAS, JOGOS E ATIVIDADES ARTÍSTICAS COMO DANÇA, TEATRO E MÚSICA.',
  },
  {
    experienceField: FIELD_CORPO,
    text: 'ADOTA HÁBITOS DE AUTOCUIDADO RELACIONADOS A HIGIENE, ALIMENTAÇÃO, CONFORTO E APARÊNCIA.',
  },
  {
    experienceField: FIELD_CORPO,
    text: 'COORDENA SUAS HABILIDADES MANUAIS NO ATENDIMENTO ADEQUADO A SEUS INTERESSES E NECESSIDADES EM SITUAÇÕES DIVERSAS.',
  },

  // --- CAMPO DE EXPERIÊNCIA: TRAÇOS, SONS, CORES E FORMAS ---
  {
    experienceField: FIELD_TRACOS,
    text: 'UTILIZA SONS PRODUZIDOS POR MATERIAIS, OBJETOS E INSTRUMENTOS MUSICAIS DURANTE BRINCADEIRAS DE FAZ DE CONTA, ENCENAÇÕES, CRIAÇÕES MUSICAIS, FESTAS.',
  },
  {
    experienceField: FIELD_TRACOS,
    text: 'EXPRESSA-SE LIVREMENTE POR MEIO DE DESENHO, PINTURA, COLAGEM, DOBRADURA E ESCULTURA, CRIANDO PRODUÇÕES BIDIMENSIONAIS.',
  },
  {
    experienceField: FIELD_TRACOS,
    text: 'RECONHECE AS QUALIDADES DO SOM (INTENSIDADE, DURAÇÃO, ALTURA E TIMBRE), UTILIZANDO-AS EM SUAS PRODUÇÕES SONORAS E AO OUVIR MÚSICAS E SONS.',
  },
  {
    experienceField: FIELD_TRACOS,
    text: 'IDENTIFICA E NOMEIA FIGURAS PLANAS (CÍRCULO, QUADRADO, RETÂNGULO E TRIÂNGULO) EM DESENHOS APRESENTADOS EM DIFERENTES DISPOSIÇÕES.',
  },

  // --- CAMPO DE EXPERIÊNCIA: ESCUTA, FALA, PENSAMENTO E IMAGINAÇÃO ---
  {
    experienceField: FIELD_ESCUTA,
    text: 'EXPRESSA IDEIAS, DESEJOS E SENTIMENTOS SOBRE SUAS VIVÊNCIAS, POR MEIO DA LINGUAGEM ORAL E ESCRITA (ESCRITA ESPONTÂNEA), DE FOTOS, DESENHOS E OUTRAS FORMAS DE EXPRESSÃO.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'INVENTA BRINCADEIRAS CANTADAS, POEMAS E CANÇÕES, CRIANDO RIMAS, ALITERAÇÕES E RITMOS.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'ESCOLHE E FOLHEIA LIVROS, PROCURANDO ORIENTAR-SE POR TEMAS E ILUSTRAÇÕES E TENTANDO IDENTIFICAR PALAVRAS CONHECIDAS.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'RECONTA HISTÓRIAS OUVIDAS.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'RECONTA HISTÓRIAS OUVIDAS PARA PRODUÇÃO DE RECONTO ESCRITO, TENDO O PROFESSOR COMO ESCRIBA.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'PRODUZ SUAS PRÓPRIAS HISTÓRIAS ORAIS E ESCRITAS (ESCRITA ESPONTÂNEA), EM SITUAÇÕES COM FUNÇÃO SOCIAL SIGNIFICATIVA.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'LEVANTA HIPÓTESES SOBRE GÊNEROS TEXTUAIS VEICULADOS EM PORTADORES CONHECIDOS, RECORRENDO A ESTRATÉGIAS DE OBSERVAÇÃO GRÁFICA E/OU DE LEITURA.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'SELECIONA LIVROS E TEXTOS DE GÊNEROS CONHECIDOS PARA LEITURA DE UM ADULTO E/OU PARA SUA PRÓPRIA LEITURA (PARTINDO DE SEU REPERTÓRIO SOBRE ESSES TEXTOS, COMO A RECUPERAÇÃO PELA MEMÓRIA, PELA LEITURA DAS ILUSTRAÇÕES, ETC.).',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'LEVANTA HIPÓTESES EM RELAÇÃO À LINGUAGEM ESCRITA, REALIZANDO REGISTROS DE PALAVRAS E TEXTOS, POR MEIO DE ESCRITA ESPONTÂNEA.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'DISTINGUE AS LETRAS DO ALFABETO DE OUTROS SINAIS GRÁFICOS.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'NOMEIA E RECITA AS LETRAS DO ALFABETO.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'LÊ E ESCREVE, RESPEITANDO A LINGUAGEM ESPONTÂNEA, EM COLABORAÇÃO COM OS COLEGAS E COM A AJUDA DO PROFESSOR.',
  },
  {
    experienceField: FIELD_ESCUTA,
    text: 'ESCREVE E RECONHECE SEU PRÓPRIO NOME POR MEIO DE DIFERENTES SUPORTES DE ESCRITA.',
  },

  // --- CAMPO DE EXPERIÊNCIA: "ESPAÇOS, TEMPOS, QUANTIDADES, RELAÇÕES E
  //     TRANSFORMAÇÕES" — página que faltava, recebida e transcrita agora.
  {
    experienceField: FIELD_ESPACOS,
    text: 'ESTABELECE RELAÇÕES DE COMPARAÇÃO ENTRE OBJETOS, OBSERVANDO SUAS PROPRIEDADES.',
  },
  {
    experienceField: FIELD_ESPACOS,
    text: 'OBSERVA E DESCREVE MUDANÇAS EM DIFERENTES MATERIAIS, RESULTANTES DE AÇÕES SOBRE ELES, EM EXPERIMENTOS ENVOLVENDO FENÔMENOS NATURAIS E ARTIFICIAIS.',
  },
  {
    experienceField: FIELD_ESPACOS,
    text: 'REGISTRA OBSERVAÇÕES, MANIPULAÇÕES E MEDIDAS, USANDO MÚLTIPLAS LINGUAGENS (DESENHOS, REGISTRO POR NÚMEROS OU ESCRITA ESPONTÂNEA), EM DIFERENTES SUPORTES.',
  },
  {
    experienceField: FIELD_ESPACOS,
    text: 'CLASSIFICA OBJETOS E FIGURAS DE ACORDO COM SUAS SEMELHANÇAS E DIFERENÇAS.',
  },
  {
    experienceField: FIELD_ESPACOS,
    // Corrigido de propósito: o documento oficial traz "NASCIMETNO" (erro
    // de digitação do próprio papel). Decisão explícita do usuário, tomada
    // aqui — diferente do resto do catálogo, que reproduz o texto literal
    // mesmo com peculiaridades de grafia.
    text: 'RELATA FATOS IMPORTANTES SOBRE SEU NASCIMENTO E DESENVOLVIMENTO, A HISTÓRIA DOS SEUS FAMILIARES E DA SUA COMUNIDADE.',
  },
  {
    experienceField: FIELD_ESPACOS,
    // "AS" sem crase, exatamente como veio no texto transcrito — mesma
    // disciplina de não alterar grafia sem confirmação explícita.
    text: 'RELACIONA NÚMEROS ATÉ 5 AS SUAS RESPECTIVAS QUANTIDADES E IDENTIFICA O ANTES E O DEPOIS EM UMA SEQUÊNCIA.',
  },
];
