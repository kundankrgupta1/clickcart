import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const rawCors =
    process.env.CORS_ORIGIN ||
    process.env.PROD_CORS_ORIGIN ||
    process.env.TEST_CORS_ORIGIN ||
    '';
  const configuredOrigins = rawCors
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const origins = Array.from(
    new Set([
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002', // admin (next dev -p 3002)
      'http://localhost:3003', // web storefront (next dev -p 3003)
      'http://localhost:3004', // warehouse WMS (next dev -p 3004)
      ...configuredOrigins,
    ]),
  );

  app.enableCors({
    origin: origins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Clickcart Commerce API')
    .setDescription('Multi-category e-commerce platform REST API (Storefront + Admin)')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  console.log(`API running on http://localhost:${port} (Swagger at /api/docs)`);
}

bootstrap();
