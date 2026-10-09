import { BadRequestException } from '@nestjs/common';
import { matchesFileSignature } from './file-signature.util';

interface UploadedFileLike {
  mimeType: string;
  buffer: Buffer;
}

// Confere o Content-Type declarado E os bytes reais: o primeiro é só o que o cliente disse.
export function assertAcceptedMimeType(
  file: UploadedFileLike,
  acceptedMimeTypes: readonly string[],
  message: string,
): void {
  if (
    !acceptedMimeTypes.includes(file.mimeType) ||
    !matchesFileSignature(file.buffer, file.mimeType)
  ) {
    throw new BadRequestException(message);
  }
}
