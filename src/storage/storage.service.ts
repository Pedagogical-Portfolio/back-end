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

// Grava em disco local — só serve pra desenvolvimento (DEMO.md, seed).
// Disco de host não é permanente na maioria das camadas gratuitas de
// produção, por isso StorageService nunca escolhe este backend sozinho
// quando as variáveis do Supabase Storage estão configuradas (ver
// SupabaseStorageBackend abaixo e .env.example).
class LocalDiskBackend implements StorageBackend {
  private readonly rootDir: string;

  constructor(configService: ConfigService) {
    this.rootDir = resolve(
      configService.get<string>('STORAGE_LOCAL_DIR') ??
        resolve(process.cwd(), 'storage'),
    );
  }

  // `key` nunca deve ser construída com dado bruto de cliente (ex.: o
  // filename original de um upload) — mesmo assim, essa validação é a
  // última linha de defesa: resolve o caminho e recusa qualquer resultado
  // que escape de `rootDir` (ex.: `key` contendo `../../etc/passwd`), que
  // de outra forma seria uma escrita/leitura arbitrária de arquivo no
  // servidor. Nunca depende de quem chama ter sanitizado a chave direito.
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

// Grava num bucket do Supabase Storage — backend de produção, escolhido
// automaticamente quando SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY existem.
// A service role key nunca deve ir pro frontend nem pra nenhuma rota
// pública: só o backend fala com o Supabase Storage, sempre por trás de
// uploadArquivo()/lerArquivo() — o mesmo contrato do backend em disco.
class SupabaseStorageBackend implements StorageBackend {
  // ReturnType em vez do tipo SupabaseClient exportado pela lib: os
  // parâmetros de tipo genérico default de createClient() e do alias
  // SupabaseClient divergem sutilmente entre si na versão instalada,
  // gerando um erro de tipo "unsafe assignment" que não existe de fato —
  // ReturnType elimina essa divergência sem precisar de type assertion.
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

// Interface própria de armazenamento (CLAUDE.md, "Regras de negócio
// críticas"): nenhum código de domínio chama SDK de storage diretamente,
// só uploadArquivo()/lerArquivo()/obterUrlAssinada() — o que muda entre
// disco local (desenvolvimento) e Supabase Storage (produção) fica
// inteiramente contido neste arquivo, escolhido uma vez na construção.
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

  // Devolve o caminho a persistir no banco — nunca uma URL: URLs assinadas
  // expiram, então a de leitura é sempre gerada sob demanda por
  // obterUrlAssinada().
  async uploadArquivo(key: string, file: StoredFileInput): Promise<string> {
    await this.backend.uploadArquivo(key, file);
    return key;
  }

  async lerArquivo(key: string): Promise<Buffer> {
    return this.backend.lerArquivo(key);
  }

  // A "assinatura" aqui é a própria rota autenticada do backend (ex.:
  // GET /report-submissions/:id/file), que já valida autor/Diretor/
  // Coordenador antes de chamar lerArquivo() — vale pros dois backends,
  // já que nenhum dos dois expõe uma URL pública de leitura direta.
  obterUrlAssinada(reportSubmissionId: string): string {
    return `/report-submissions/${reportSubmissionId}/file`;
  }
}
