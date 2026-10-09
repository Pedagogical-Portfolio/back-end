// "Hoje" em UTC, não fuso local — mesma convenção usada em toda checagem de
// data do backend (Frequência, Avaliação por Etapa). UTC evita que uma
// chamada feita "ontem à noite" num fuso negativo (ex.: Brasil) vire "hoje"
// ou "amanhã" dependendo de onde o processo roda.
export function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}
