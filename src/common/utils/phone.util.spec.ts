import { isValidBrazilianPhone, normalizeBrazilianPhone } from './phone.util';

describe('isValidBrazilianPhone', () => {
  it.each([
    '(31) 98765-4321',
    '(11) 91234-5678',
    '(31) 3456-7890',
    '(99) 2345-6789',
  ])('accepts %s', (phone) => expect(isValidBrazilianPhone(phone)).toBe(true));

  it.each([
    ['without mask', '31987654321'],
    ['DDD below 11', '(10) 98765-4321'],
    ['DDD with zero in the second digit', '(30) 98765-4321'],
    ['9-digit number not starting with 9', '(31) 88765-4321'],
    ['landline starting with 1', '(31) 1456-7890'],
    ['too short', '(31) 345-7890'],
    ['letters', '(31) 9876a-4321'],
    ['empty', ''],
  ])('rejects %s', (_case, phone) =>
    expect(isValidBrazilianPhone(phone)).toBe(false),
  );
});

describe('normalizeBrazilianPhone', () => {
  it.each([
    ['31987654321', '(31) 98765-4321'],
    ['31 98765-4321', '(31) 98765-4321'],
    ['+55 (31) 98765-4321', '(31) 98765-4321'],
    ['(31) 3456-7890', '(31) 3456-7890'],
    ['3134567890', '(31) 3456-7890'],
  ])('turns %s into %s', (raw, expected) =>
    expect(normalizeBrazilianPhone(raw)).toBe(expected),
  );

  it.each([
    '',
    'abc',
    '12345',
    '319876543210000',
    '(00) 98765-4321',
    '31887654321',
  ])('returns null for %j', (raw) =>
    expect(normalizeBrazilianPhone(raw)).toBeNull(),
  );
});
