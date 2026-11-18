import { registerDecorator, type ValidationOptions } from 'class-validator';

const FORMATTED_PHONE = /^\((\d{2})\) (\d{4,5})-(\d{4})$/;

// Telefone brasileiro já formatado, como nas contas: (XX) XXXX-XXXX ou (XX) 9XXXX-XXXX.
// O DDD vai de 11 a 99 (sem zero na segunda posição); celular de 9 dígitos começa em 9; fixo, em 2 a 9.
export function isValidBrazilianPhone(value: string): boolean {
  const match = FORMATTED_PHONE.exec(value);
  if (!match) return false;
  const [, ddd, prefix] = match;
  if (Number(ddd) < 11 || ddd[1] === '0') return false;
  return prefix.length === 5 ? prefix[0] === '9' : /^[2-9]/.test(prefix);
}

// Para planilhas: aceita 31987654321, "31 98765-4321", "+55 (31) 98765-4321" e devolve o formato único.
export function normalizeBrazilianPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('55')) digits = digits.slice(2);
  if (digits.length !== 10 && digits.length !== 11) return null;
  const rest = digits.slice(2);
  const formatted = `(${digits.slice(0, 2)}) ${rest.slice(0, -4)}-${rest.slice(-4)}`;
  return isValidBrazilianPhone(formatted) ? formatted : null;
}

export const BRAZILIAN_PHONE_MESSAGE =
  'Telefone inválido: use DDD + número, como (31) 98765-4321 ou (31) 3456-7890.';

export function IsBrazilianPhone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: { message: BRAZILIAN_PHONE_MESSAGE, ...validationOptions },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isValidBrazilianPhone(value),
      },
    });
  };
}
