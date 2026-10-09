import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { validationExceptionFactory } from './common/validation-exception.factory';
import { parseCorsOrigins } from './common/utils/cors-origins.util';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Headers de segurança padrão (X-Content-Type-Options, X-Frame-Options,
  // Strict-Transport-Security, remove X-Powered-By, etc.) — nenhum estava
  // presente antes. CSP fica desligada aqui de propósito: esta API nunca
  // serve o HTML do SPA (isso é responsabilidade do host do frontend), só
  // JSON e a UI do Swagger em dev — uma CSP genérica quebraria os scripts
  // inline que o swagger-ui-dist usa pra montar a própria página.
  app.use(helmet({ contentSecurityPolicy: false }));

  // Origens do frontend liberadas via env (12-factor) — o SPA roda em outro
  // domínio/porta. Tokens vão no header Authorization, não em cookies, então
  // não é necessário credentials.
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

  // Contrato OpenAPI entre backend e frontend (padrão de backend do
  // CLAUDE.md). Desligado em produção: não há motivo para anunciar
  // publicamente a superfície da API de uma escola-piloto hospedada em
  // camada gratuita, sem WAF na frente.
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Portfólio Pedagógico API')
      .setDescription('Contrato da API do Portfólio Pedagógico PWA')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
