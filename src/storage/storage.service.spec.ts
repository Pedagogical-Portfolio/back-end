import { BadRequestException } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { StorageService } from './storage.service';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

const TEST_ROOT = join(process.cwd(), 'storage-test-tmp');

describe('StorageService (disco local — path traversal)', () => {
  let service: StorageService;

  beforeEach(() => {
    const configService = {
      get: (key: string) =>
        key === 'STORAGE_LOCAL_DIR' ? TEST_ROOT : undefined,
    } as unknown as ConfigService;
    service = new StorageService(configService);
  });

  afterAll(async () => {
    await rm(TEST_ROOT, { recursive: true, force: true });
  });

  it('writes and reads back a file under a well-formed key', async () => {
    const key = 'report-submissions/sub-1/123-file.pdf';
    await service.uploadArquivo(key, {
      buffer: Buffer.from('conteudo'),
      originalName: 'file.pdf',
      mimeType: 'application/pdf',
    });

    const read = await service.lerArquivo(key);
    expect(read.toString()).toBe('conteudo');
  });

  it('refuses to write outside the storage root even with a traversal key', async () => {
    await expect(
      service.uploadArquivo('../../outside.txt', {
        buffer: Buffer.from('conteudo'),
        originalName: 'outside.txt',
        mimeType: 'text/plain',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to read outside the storage root even with a traversal key', async () => {
    await expect(
      service.lerArquivo('../../../../etc/passwd'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('StorageService (Supabase Storage — escolhido quando configurado)', () => {
  const uploadMock = jest.fn();
  const downloadMock = jest.fn();
  const fromMock = jest.fn(() => ({
    upload: uploadMock,
    download: downloadMock,
  }));

  beforeEach(() => {
    jest.clearAllMocks();
    fromMock.mockReturnValue({ upload: uploadMock, download: downloadMock });
    (createClient as jest.Mock).mockReturnValue({
      storage: { from: fromMock },
    });
  });

  function buildService(bucket?: string): StorageService {
    const configService = {
      get: (key: string) => {
        if (key === 'SUPABASE_URL') return 'https://example.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service-role-key';
        if (key === 'SUPABASE_STORAGE_BUCKET') return bucket;
        return undefined;
      },
    } as unknown as ConfigService;
    return new StorageService(configService);
  }

  it('uploads through the Supabase Storage client instead of touching disk', async () => {
    uploadMock.mockResolvedValue({ error: null });
    const service = buildService('meu-bucket');

    await service.uploadArquivo('report-submissions/sub-1/arquivo.pdf', {
      buffer: Buffer.from('conteudo'),
      originalName: 'arquivo.pdf',
      mimeType: 'application/pdf',
    });

    expect(fromMock).toHaveBeenCalledWith('meu-bucket');
    expect(uploadMock).toHaveBeenCalledWith(
      'report-submissions/sub-1/arquivo.pdf',
      expect.any(Buffer),
      { contentType: 'application/pdf', upsert: true },
    );
  });

  it('falls back to a default bucket name when none is configured', async () => {
    uploadMock.mockResolvedValue({ error: null });
    const service = buildService(undefined);

    await service.uploadArquivo('k', {
      buffer: Buffer.from('x'),
      originalName: 'x.pdf',
      mimeType: 'application/pdf',
    });

    expect(fromMock).toHaveBeenCalledWith('portfolio-pedagogico');
  });

  it('reads a file back as a Buffer from the Supabase Storage client', async () => {
    // TextEncoder: Buffer.from(str).buffer expõe o pool interno do Node (8 KB).
    downloadMock.mockResolvedValue({
      data: {
        arrayBuffer: () =>
          Promise.resolve(new TextEncoder().encode('conteudo').buffer),
      },
      error: null,
    });
    const service = buildService('meu-bucket');

    const result = await service.lerArquivo(
      'report-submissions/sub-1/arquivo.pdf',
    );

    expect(Buffer.isBuffer(result)).toBe(true);
    expect(result.toString()).toBe('conteudo');
  });

  it('raises a BadRequestException when the Supabase Storage client reports an error', async () => {
    uploadMock.mockResolvedValue({
      error: { message: 'bucket não encontrado' },
    });
    const service = buildService('meu-bucket');

    await expect(
      service.uploadArquivo('k', {
        buffer: Buffer.from('x'),
        originalName: 'x.pdf',
        mimeType: 'application/pdf',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
