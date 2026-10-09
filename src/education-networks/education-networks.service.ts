import { Injectable, NotFoundException } from '@nestjs/common';
import {
  EducationNetworkRepository,
  type EducationNetwork,
} from '../database/repositories/educationNetwork.repository';
import {
  StorageService,
  type StoredFileInput,
} from '../storage/storage.service';
import { assertAcceptedMimeType } from '../common/utils/assert-accepted-mime-type.util';
import { assertFound } from '../common/utils/assert-found.util';

// Sem SVG: é XML executável e seria renderizado dentro do documento.
const ALLOWED_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024;

@Injectable()
export class EducationNetworksService {
  constructor(
    private readonly educationNetworkRepository: EducationNetworkRepository,
    private readonly storageService: StorageService,
  ) {}

  async findForSchool(schoolId: string): Promise<EducationNetwork> {
    return assertFound(
      await this.educationNetworkRepository.findBySchoolId(schoolId),
      'Rede de ensino não encontrada',
    );
  }

  async update(
    schoolId: string,
    values: Partial<EducationNetwork>,
  ): Promise<EducationNetwork> {
    const network = await this.findForSchool(schoolId);
    return assertFound(
      await this.educationNetworkRepository.update(network.id, values),
      'Rede de ensino não encontrada',
    );
  }

  async uploadLogo(
    schoolId: string,
    file: StoredFileInput,
  ): Promise<EducationNetwork> {
    assertAcceptedMimeType(
      file,
      ALLOWED_LOGO_MIME_TYPES,
      'Envie uma imagem PNG, JPEG ou WEBP para o logo.',
    );
    const network = await this.findForSchool(schoolId);
    // Timestamp no nome: o navegador cacheia o logo pelo caminho.
    const key = `education-networks/${network.id}/${Date.now()}-logo`;
    const logoPath = await this.storageService.uploadArquivo(key, file);
    return this.update(schoolId, { logoPath });
  }

  async readLogo(schoolId: string): Promise<Buffer> {
    const network = await this.findForSchool(schoolId);
    if (!network.logoPath) {
      throw new NotFoundException('Esta rede não tem logo configurado');
    }
    return this.storageService.lerArquivo(network.logoPath);
  }
}
