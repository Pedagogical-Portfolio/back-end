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

// Formatos aceitos para o logo institucional. SVG fica de fora de
// propósito: é XML executável (pode carregar <script>), e o logo é
// renderizado dentro do documento — um SVG hostil enviado por um
// Coordenador comprometeria quem abrisse o relatório.
const ALLOWED_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024;

@Injectable()
export class EducationNetworksService {
  constructor(
    private readonly educationNetworkRepository: EducationNetworkRepository,
    private readonly storageService: StorageService,
  ) {}

  // Sempre resolvida a partir do schoolId do token, nunca de um networkId
  // enviado pelo cliente — do contrário um Coordenador poderia ler/editar
  // a identidade de outra secretaria informando o id dela.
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
    // Nome de arquivo com timestamp: o navegador cacheia o logo pelo
    // caminho, então reusar a mesma chave faria a troca do logo não
    // aparecer até o cache expirar.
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
