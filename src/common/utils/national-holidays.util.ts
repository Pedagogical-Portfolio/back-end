export interface NationalHoliday {
  date: string;
  name: string;
  category: 'national_holiday' | 'recess';
  // Ponto facultativo (Carnaval, Corpus Christi): sugerido, mas vem
  // desmarcado na revisão — cada escola decide se fecha.
  optional: boolean;
}

function holiday(date: string, name: string): NationalHoliday {
  return { date, name, category: 'national_holiday', optional: false };
}

function optionalDay(date: string, name: string): NationalHoliday {
  return { date, name, category: 'recess', optional: true };
}

// Lista FIXA, revisada manualmente (decisão do usuário: nada calculado
// automaticamente). Todo ano: conferir as datas móveis (Carnaval, Sexta-feira
// Santa, Corpus Christi) e acrescentar o ano seguinte aqui antes de dezembro.
// Feriados nacionais de lei (Lei 662/1949, 6.802/1980, 14.759/2023) + pontos
// facultativos federais mais comuns. "Dia de Eleição" não entra: não é feriado.
export const NATIONAL_HOLIDAYS_BY_YEAR: Record<number, NationalHoliday[]> = {
  2026: [
    holiday('2026-01-01', 'Confraternização Universal'),
    optionalDay('2026-02-16', 'Carnaval'),
    optionalDay('2026-02-17', 'Carnaval'),
    holiday('2026-04-03', 'Sexta-feira Santa'),
    holiday('2026-04-21', 'Tiradentes'),
    holiday('2026-05-01', 'Dia do Trabalho'),
    optionalDay('2026-06-04', 'Corpus Christi'),
    holiday('2026-09-07', 'Independência do Brasil'),
    holiday('2026-10-12', 'Nossa Senhora Aparecida'),
    holiday('2026-11-02', 'Finados'),
    holiday('2026-11-15', 'Proclamação da República'),
    holiday('2026-11-20', 'Dia Nacional de Zumbi e da Consciência Negra'),
    holiday('2026-12-25', 'Natal'),
  ],
  2027: [
    holiday('2027-01-01', 'Confraternização Universal'),
    optionalDay('2027-02-08', 'Carnaval'),
    optionalDay('2027-02-09', 'Carnaval'),
    holiday('2027-03-26', 'Sexta-feira Santa'),
    holiday('2027-04-21', 'Tiradentes'),
    holiday('2027-05-01', 'Dia do Trabalho'),
    optionalDay('2027-05-27', 'Corpus Christi'),
    holiday('2027-09-07', 'Independência do Brasil'),
    holiday('2027-10-12', 'Nossa Senhora Aparecida'),
    holiday('2027-11-02', 'Finados'),
    holiday('2027-11-15', 'Proclamação da República'),
    holiday('2027-11-20', 'Dia Nacional de Zumbi e da Consciência Negra'),
    holiday('2027-12-25', 'Natal'),
  ],
};

export function availableNationalHolidayYears(): number[] {
  return Object.keys(NATIONAL_HOLIDAYS_BY_YEAR)
    .map(Number)
    .sort((a, b) => a - b);
}

// Fonte única dos feriados sugeridos — usada pela aba "Feriados padrão", pelo
// modelo de importação e pelo seed. Só sugere: o que vale para a escola é o
// que vira Evento no calendário (editável/excluível). Ano não revisado ainda
// devolve lista vazia.
export function listNationalHolidays(year: number): NationalHoliday[] {
  return NATIONAL_HOLIDAYS_BY_YEAR[year] ?? [];
}
