import { currentSchoolYear } from '../src/common/utils/current-school-year.util';

// Cadastro novo só no ano corrente: os testes criam anos letivos deste ano.
export const TEST_YEAR = currentSchoolYear();

export interface DateWindow {
  startDate: string;
  endDate: string;
}

// Janela do ano corrente que nunca contém hoje: o ano letivo de teste não vira o "atual"
// (por data) das outras suítes, papel que antes cabia aos anos futuros (2030, 2034…).
export function quietWindow(now: Date = new Date()): DateWindow {
  const inSecondHalf = now.getMonth() >= 6;
  return inSecondHalf
    ? { startDate: `${TEST_YEAR}-01-02`, endDate: `${TEST_YEAR}-06-15` }
    : { startDate: `${TEST_YEAR}-07-15`, endDate: `${TEST_YEAR}-12-15` };
}
