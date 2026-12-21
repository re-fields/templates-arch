import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppConfig } from './config';
import { Observability } from './observability';
import { ErrorFilter } from './http/error.filter';

export async function createApp(config: AppConfig) {
  const app = await NestFactory.create(AppModule.register(config), {
    abortOnError: false,
    logger: false,
  });
  const monitoring = app.get(Observability);
  app.use(monitoring.middleware);
  app.use(helmet());
  if (config.corsOrigins)
    app.enableCors({ origin: config.corsOrigins, exposedHeaders: ['x-request-id'] });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ErrorFilter(monitoring));
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: { target: false, value: false },
    }),
  );
  if (config.swaggerEnabled) {
    const builder = new DocumentBuilder().setTitle(config.serviceName).setVersion('1.0');
    if (config.auth) builder.addBearerAuth().addSecurityRequirements('bearer');
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, builder.build()));
  }
  return app;
}
