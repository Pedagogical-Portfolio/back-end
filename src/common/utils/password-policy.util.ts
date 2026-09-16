import {
  registerDecorator,
  ValidatorConstraint,
  type ValidationOptions,
  type ValidatorConstraintInterface,
} from 'class-validator';

// Único lugar onde as 4 regras de senha existem de verdade — tanto a
// validação (DTO de trocar senha) quanto a geração de senha temporária
// (Suporte criando um Coordenador) partem daqui, pra nunca divergir uma da
// outra (ex.: gerar uma senha temporária que a própria política rejeitaria
// no primeiro login).
export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_POLICY_RULES: {
  key: string;
  label: string;
  test: (password: string) => boolean;
}[] = [
  {
    key: 'minLength',
    label: `Mínimo de ${PASSWORD_MIN_LENGTH} caracteres`,
    test: (password) => password.length >= PASSWORD_MIN_LENGTH,
  },
  {
    key: 'hasUpperLower',
    label: 'Letras maiúsculas e minúsculas',
    test: (password) => /[a-z]/.test(password) && /[A-Z]/.test(password),
  },
  {
    key: 'hasDigit',
    label: 'Números',
    test: (password) => /\d/.test(password),
  },
  {
    key: 'hasSpecial',
    label: 'Caractere especial',
    test: (password) => /[^A-Za-z0-9]/.test(password),
  },
];

export function isPasswordPolicyCompliant(password: string): boolean {
  return PASSWORD_POLICY_RULES.every((rule) => rule.test(password));
}

@ValidatorConstraint({ name: 'isStrongPassword', async: false })
class IsStrongPasswordConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isPasswordPolicyCompliant(value);
  }

  defaultMessage(): string {
    return 'A senha não atende aos requisitos mínimos de segurança.';
  }
}

// Decorator de DTO — mantém a checagem de política de senha num só lugar
// (a classe acima), em vez de um @Matches(regex) reescrevendo a mesma
// regra numa segunda forma dentro de cada DTO que recebe uma senha nova.
export function IsStrongPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsStrongPasswordConstraint,
    });
  };
}

// Nome ou telefone mais curtos que o normal não podem travar a geração —
// completa repetindo ciclicamente as letras/dígitos disponíveis em vez de
// falhar. 'Usr' é o único caso sem nenhuma letra aproveitável (ex.: primeiro
// nome todo numérico/símbolos).
function cyclicPad(letters: string, length: number): string {
  if (letters.length === 0) return 'Usr'.slice(0, length);
  let result = '';
  for (let i = 0; i < length; i += 1) result += letters[i % letters.length];
  return result;
}

// Senha temporária isenta de isPasswordPolicyCompliant() por decisão
// explícita — essa política rege só a senha escolhida pela própria pessoa em
// PATCH /auth/change-password. Regra: 3 primeiras letras do primeiro nome
// (maiúscula inicial) + 3 últimos dígitos do telefone cadastrado — não é
// aleatória: quem cria a conta já sabe/consegue reconstruir a senha na hora
// de repassar pro usuário.
export function generateTemporaryPassword(name: string, phone: string): string {
  const firstToken = name.trim().split(/\s+/)[0] ?? '';
  const letters = firstToken.replace(/[^\p{L}]/gu, '');
  const namePart =
    letters.length >= 3 ? letters.slice(0, 3) : cyclicPad(letters, 3);
  const namePartTitled =
    namePart[0].toUpperCase() + namePart.slice(1).toLowerCase();

  const digits = phone.replace(/\D/g, '');
  const phonePart =
    digits.length >= 3 ? digits.slice(-3) : digits.padStart(3, '0');

  return `${namePartTitled}${phonePart}`;
}
