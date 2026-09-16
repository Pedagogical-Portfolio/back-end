import { BadRequestException } from '@nestjs/common';
import { matchesFileSignature } from './file-signature.util';

interface UploadedFileLike {
  mimeType: string;
  buffer: Buffer;
}

// Allowlist de tipo de arquivo — repetido em EducationNetworksService
// (logo), ReportSubmissionsService (relatório) e StudentImportService
// (planilha), cada um com seu próprio array/Set e sua própria
// BadRequestException. O tamanho já é limitado uma vez só, no
// FileInterceptor de cada controller (Multer) — isto aqui cobre só o que
// sobrava duplicado: a checagem de tipo.
//
// Duas checagens, não uma: o Content-Type declarado precisa estar na
// allowlist E os bytes reais do arquivo precisam bater com a assinatura
// esperada daquele tipo — o primeiro sozinho é so o que o cliente disse que
// mandou, não o que de fato mandou.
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
