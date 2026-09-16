import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ChangePasswordDto } from './change-password.dto';

async function validateNewPassword(newPassword: string) {
  const dto = plainToInstance(ChangePasswordDto, { newPassword });
  return validate(dto);
}

describe('ChangePasswordDto', () => {
  it('accepts a password that satisfies the policy', async () => {
    const errors = await validateNewPassword('StrongPass1!');
    expect(errors).toHaveLength(0);
  });

  it('rejects a password missing a required character class', async () => {
    // Tudo minúsculo + número, sem maiúscula nem caractere especial.
    const errors = await validateNewPassword('alllower1');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints).toHaveProperty('isStrongPassword');
  });

  it('rejects a password shorter than the minimum length', async () => {
    const errors = await validateNewPassword('Ab1!xyz');
    expect(errors.length).toBeGreaterThan(0);
  });
});
