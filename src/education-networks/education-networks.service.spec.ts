import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EducationNetworksService } from './education-networks.service';
import type { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import type { StorageService } from '../storage/storage.service';

const SCHOOL_ID = 'school-1';
const NETWORK_ID = 'network-1';

function buildService(
  overrides: {
    educationNetworkRepository?: Partial<EducationNetworkRepository>;
    storageService?: Partial<StorageService>;
  } = {},
) {
  const educationNetworkRepository = {
    findBySchoolId: jest
      .fn()
      .mockResolvedValue({ id: NETWORK_ID, name: 'Rede', logoPath: null }),
    update: jest
      .fn()
      .mockImplementation((id: string, values: object) =>
        Promise.resolve({ id, name: 'Rede', ...values }),
      ),
    ...overrides.educationNetworkRepository,
  } as unknown as EducationNetworkRepository;

  const storageService = {
    uploadArquivo: jest
      .fn()
      .mockImplementation((key: string) => Promise.resolve(key)),
    lerArquivo: jest.fn().mockResolvedValue(Buffer.from('logo')),
    ...overrides.storageService,
  } as unknown as StorageService;

  return {
    service: new EducationNetworksService(
      educationNetworkRepository,
      storageService,
    ),
    educationNetworkRepository,
    storageService,
  };
}

describe('EducationNetworksService', () => {
  // A rede é sempre resolvida pelo schoolId do token — nunca por um
  // networkId vindo do cliente, que permitiria ler/editar a identidade de
  // outra secretaria.
  it('resolves the network from the authenticated schoolId', async () => {
    const { service, educationNetworkRepository } = buildService();

    await service.findForSchool(SCHOOL_ID);

    expect(educationNetworkRepository.findBySchoolId).toHaveBeenCalledWith(
      SCHOOL_ID,
    );
  });

  it('raises not found when the school has no network resolvable', async () => {
    const { service } = buildService({
      educationNetworkRepository: {
        findBySchoolId: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(service.findForSchool(SCHOOL_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects a logo that is not an accepted image type', async () => {
    const { service, storageService } = buildService();

    await expect(
      service.uploadLogo(SCHOOL_ID, {
        buffer: Buffer.from('<svg onload=alert(1)>'),
        originalName: 'logo.svg',
        mimeType: 'image/svg+xml',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(storageService.uploadArquivo).not.toHaveBeenCalled();
  });

  it('stores an accepted logo under the network and persists only the path', async () => {
    const { service, storageService, educationNetworkRepository } =
      buildService();

    // Assinatura PNG de verdade (magic bytes) — desde que
    // assertAcceptedMimeType passou a checar o conteúdo real do arquivo,
    // não só o Content-Type declarado, um buffer arbitrário não basta mais
    // pra simular um upload aceito.
    const pngSignature = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    const result = await service.uploadLogo(SCHOOL_ID, {
      buffer: pngSignature,
      originalName: 'brasao.png',
      mimeType: 'image/png',
    });

    const [storedKey] = (storageService.uploadArquivo as jest.Mock).mock
      .calls[0] as [string];
    expect(storedKey).toContain(`education-networks/${NETWORK_ID}/`);
    expect(educationNetworkRepository.update).toHaveBeenCalledWith(
      NETWORK_ID,
      expect.objectContaining({ logoPath: storedKey }),
    );
    // Nunca uma URL — só o caminho no storage (CLAUDE.md).
    expect(result.logoPath).not.toMatch(/^https?:/);
  });

  it('raises not found when reading a logo the network never configured', async () => {
    const { service } = buildService({
      educationNetworkRepository: {
        findBySchoolId: jest
          .fn()
          .mockResolvedValue({ id: NETWORK_ID, name: 'Rede', logoPath: null }),
      },
    });

    await expect(service.readLogo(SCHOOL_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
