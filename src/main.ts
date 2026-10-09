import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { validationExceptionFactory } from './common/validation-exception.factory';
import { parseCorsOrigins } from './common/utils/cors-origins.util';
import { parseTrustProxyHops } from './common/utils/trust-proxy.util';

async function bootstrap() {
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
