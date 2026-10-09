import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { createClient } from '@supabase/supabase-js';

export interface StoredFileInput {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}

interface StorageBackend {
  uploadArquivo(key: string, file: StoredFileInput): Promise<void>;
  lerArquivo(key: string): Promise<Buffer>;
}

// Só para desenvolvimento: disco de host não é permanente na maioria das camadas gratuitas.
class LocalDiskBackend implements StorageBackend {
  private readonly rootDir: string;

  constructor(configService: ConfigService) {
    this.rootDir = resolve(
      configService.get<string>('STORAGE_LOCAL_DIR') ??
        resolve(process.cwd(), 'storage'),
    );
  }

  // Última linha de defesa contra path traversal: recusa caminho fora de rootDir.
  private resolveWithinRoot(key: string): string {
    const fullPath = resolve(this.rootDir, key);
    const rootWithSeparator = this.rootDir.endsWith(sep)
      ? this.rootDir
      : this.rootDir + sep;
    if (fullPath !== this.rootDir && !fullPath.startsWith(rootWithSeparator)) {
      throw new BadRequestException('Caminho de armazenamento inválido.');
    }
    return fullPath;
  }

  async uploadArquivo(key: string, file: StoredFileInput): Promise<void> {
    const fullPath = this.resolveWithinRoot(key);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, file.buffer);
  }

  async lerArquivo(key: string): Promise<Buffer> {
    return readFile(this.resolveWithinRoot(key));
  }
}

// Escolhido quando SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY existem; a service role key nunca vai ao frontend.
class SupabaseStorageBackend implements StorageBackend {
  // ReturnType evita a divergência de genéricos entre createClient() e SupabaseClient na versão instalada.
  private readonly client: ReturnType<typeof createClient>;
  private readonly bucket: string;

  constructor(url: string, serviceRoleKey: string, bucket: string) {
    this.client = createClient(url, serviceRoleKey);
    this.bucket = bucket;
  }

  async uploadArquivo(key: string, file: StoredFileInput): Promise<void> {
    const { error } = await this.client.storage
      .from(this.bucket)
      .upload(key, file.buffer, { contentType: file.mimeType, upsert: true });
    if (error) {
      throw new BadRequestException(
        `Falha ao enviar arquivo para o armazenamento: ${error.message}`,
      );
    }
  }

  async lerArquivo(key: string): Promise<Buffer> {
    const { data, error } = await this.client.storage
      .from(this.bucket)
      .download(key);
    if (error || !data) {
      throw new BadRequestException(
        `Falha ao ler arquivo do armazenamento: ${error?.message ?? 'não encontrado'}`,
      );
    }
    return Buffer.from(await data.arrayBuffer());
  }
}

@Injectable()
export class StorageService {
  private readonly backend: StorageBackend;

  constructor(configService: ConfigService) {
    const supabaseUrl = configService.get<string>('SUPABASE_URL');
    const supabaseKey = configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');

    this.backend =
      supabaseUrl && supabaseKey
        ? new SupabaseStorageBackend(
            supabaseUrl,
            supabaseKey,
            configService.get<string>('SUPABASE_STORAGE_BUCKET') ??
              'portfolio-pedagogico',
          )
        : new LocalDiskBackend(configService);
  }

  // Devolve o caminho, nunca URL (URLs assinadas expiram).
  async uploadArquivo(key: string, file: StoredFileInput): Promise<string> {
    await this.backend.uploadArquivo(key, file);
    return key;
  }

  async lerArquivo(key: string): Promise<Buffer> {
    return this.backend.lerArquivo(key);
  }

  // A "assinatura" é a própria rota autenticada do backend, que valida o acesso antes de lerArquivo().
  obterUrlAssinada(reportSubmissionId: string): string {
    return `/report-submissions/${reportSubmissionId}/file`;
  }
}
