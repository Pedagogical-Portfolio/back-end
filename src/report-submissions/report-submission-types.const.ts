export const REPORT_SUBMISSION_TYPES = [
  'frequencia',
  'avaliacao',
  'conteudo',
] as const;

export type ReportSubmissionType = (typeof REPORT_SUBMISSION_TYPES)[number];

export const REPORT_SUBMISSION_TYPE_LABELS: Record<
  ReportSubmissionType,
  string
> = {
  frequencia: 'Frequência',
  avaliacao: 'Avaliação',
  conteudo: 'Conteúdo',
};
