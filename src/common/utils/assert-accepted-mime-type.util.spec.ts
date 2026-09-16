import { BadRequestException } from '@nestjs/common';
import { assertAcceptedMimeType } from './assert-accepted-mime-type.util';

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

describe('assertAcceptedMimeType', () => {
  it('accepts a file whose declared type and real content signature match', () => {
    expect(() =>
      assertAcceptedMimeType(
        { mimeType: 'image/png', buffer: PNG_SIGNATURE },
        ['image/png'],
        'Tipo não aceito',
      ),
    ).not.toThrow();
  });

  it('rejects a mime type outside the allowlist', () => {
    expect(() =>
      assertAcceptedMimeType(
        { mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') },
        ['image/png'],
        'Tipo não aceito',
      ),
    ).toThrow(BadRequestException);
  });

  // O caso que importa de verdade: um cliente pode declarar qualquer
  // Content-Type que quiser num upload multipart — sem checar os bytes
  // reais, um arquivo HTML/script disfarçado de imagem passaria pela
  // allowlist normalmente.
  it('rejects a file whose declared type is in the allowlist but whose real bytes do not match it', () => {
    const htmlDisguisedAsPng = Buffer.from('<script>alert(1)</script>');

    expect(() =>
      assertAcceptedMimeType(
        { mimeType: 'image/png', buffer: htmlDisguisedAsPng },
        ['image/png'],
        'Tipo não aceito',
      ),
    ).toThrow(BadRequestException);
  });
});
