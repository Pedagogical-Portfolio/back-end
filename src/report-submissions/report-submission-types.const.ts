// Os 3 blocos que compõem a entrega de uma etapa (item 1 do pedido de
// ajustes) — fonte única usada tanto pelo fan-out (report-cycles.service.ts,
// gera as 3 linhas por turma) quanto pela listagem/filtro
// (list-report-submissions-query.dto.ts) e pelas notificações
// (report-submissions.service.ts), pra nunca haver uma segunda lista de
// tipos divergente.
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
