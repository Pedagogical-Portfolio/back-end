import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import postgres from 'postgres';
import { AppModule } from './app.module';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { validationExceptionFactory } from './common/validation-exception.factory';
import { parseCorsOrigins } from './common/utils/cors-origins.util';
import { parseTrustProxyHops } from './common/utils/trust-proxy.util';
import {
  findPendingMigrations,
  readMigrationJournal,
} from './database/migration-guard';

async function assertDatabaseIsMigrated(): Promise<void> {
  // Também em desenvolvimento: banco local sem migration dá 500 só na tela que usa a parte nova.
  if (process.env.NODE_ENV === 'test') return;
  const client = postgres(process.env.DATABASE_URL ?? '', {
    max: 1,
    prepare: false,
  });
  const pending = await findPendingMigrations(client, readMigrationJournal());
  await client.end();
  if (pending.length > 0) {
    console.error(
      `Migrations pendentes no banco: ${pending.join(', ')}. Aplique com "npm run db:migrate" (em produção, antes do deploy: README.md, seção Deploy).`,
    );
    process.exit(1);
  }
}

async function bootstrap() {
  await assertDatabaseIsMigrated();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.set('trust proxy', parseTrustProxyHops(process.env.TRUST_PROXY_HOPS));

  // CSP desligada: a API só serve JSON e o Swagger em dev, cuja UI usa scripts inline.
  app.use(helmet({ contentSecurityPolicy: false }));

  // Tokens vão no header Authorization, não em cookies: sem credentials.
  app.enableCors({
    origin: parseCorsOrigins(process.env.CORS_ORIGIN),
  });

  app.use(requestIdMiddleware);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );

  // Swagger desligado em produção: não expõe a superfície da API.
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('SIPED API')
      .setDescription(
        'Contrato da API do SIPED (Sistema Integrado Pedagógico de Educação e Desenvolvimento)',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
