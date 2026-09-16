import {
  generateTemporaryPassword,
  isPasswordPolicyCompliant,
} from './password-policy.util';

describe('password-policy.util', () => {
  describe('isPasswordPolicyCompliant', () => {
    it('accepts a password satisfying all 4 rules', () => {
      expect(isPasswordPolicyCompliant('Abcdef1!')).toBe(true);
    });

    // Uma falha isolada por vez — se uma regra for removida por engano no
    // futuro, o teste específico dela quebra, não um teste genérico só
    // "senha fraca rejeitada".
    it('rejects a password shorter than the minimum length', () => {
      expect(isPasswordPolicyCompliant('Ab1!xyz')).toBe(false);
    });

    it('rejects a password without both upper and lower case', () => {
      expect(isPasswordPolicyCompliant('abcdefg1!')).toBe(false);
      expect(isPasswordPolicyCompliant('ABCDEFG1!')).toBe(false);
    });

    it('rejects a password without a digit', () => {
      expect(isPasswordPolicyCompliant('Abcdefgh!')).toBe(false);
    });

    it('rejects a password without a special character', () => {
      expect(isPasswordPolicyCompliant('Abcdefg1')).toBe(false);
    });
  });

  describe('generateTemporaryPassword', () => {
    // Determinística por decisão explícita (não aleatória) — e isenta da
    // política forte acima, que rege só a senha escolhida pela própria
    // pessoa em PATCH /auth/change-password.
    it.each([
      ['exemplo exato do usuário', 'Kaiky Pires', '(11) 98765-3042', 'Kai042'],
      ['nome com um só token', 'Ana', '(21) 91234-5678', 'Ana678'],
      [
        'maiúsculo/minúsculo misto no nome de entrada',
        'kAIKY pires',
        '(11) 98765-3042',
        'Kai042',
      ],
      ['nome com acento', 'Álvaro Souza', '(11) 98765-1234', 'Álv234'],
    ])('%s: (%s, %s) → %s', (_label, name, phone, expected) => {
      expect(generateTemporaryPassword(name, phone)).toBe(expected);
    });

    it('pads a first name shorter than 3 letters by repeating its letters cyclically', () => {
      expect(generateTemporaryPassword('Jo Silva', '(11) 98765-1234')).toBe(
        'Joj234',
      );
    });

    it('falls back to "Usr" when the first name has no usable letters', () => {
      expect(generateTemporaryPassword('123', '(11) 98765-1234')).toBe(
        'Usr234',
      );
    });

    it('pads a phone shorter than 3 digits with leading zeros', () => {
      expect(generateTemporaryPassword('Kaiky Pires', '42')).toBe('Kai042');
    });

    it('is exempt from the strong password policy (short, no special char)', () => {
      const password = generateTemporaryPassword(
        'Kaiky Pires',
        '(11) 98765-3042',
      );
      expect(isPasswordPolicyCompliant(password)).toBe(false);
    });
  });
});
