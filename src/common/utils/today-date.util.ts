// "Hoje" em UTC, a mesma convenção de toda checagem de data do backend.
export function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}
