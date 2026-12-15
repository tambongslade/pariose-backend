import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { UPLOADS_DIR } from './uploads/uploads.module';
import { mkdirSync } from 'fs';
import { I18nExceptionFilter, I18nInterceptor } from './common/i18n/i18n.interceptor';
import { ValidationPipe, ClassSerializerInterceptor } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { WinstonModule } from 'nest-winston';
import { AppModule } from './app.module';
import { installAuditQueryHook } from './common/logging/audit-context';
import { winstonConfig } from './config/logger.config';

// Pass user / IP / request id to PostgreSQL before each write (journal_modifications)
installAuditQueryHook();

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: WinstonModule.createLogger(winstonConfig),
  });

  // Enable CORS
  // Uploaded photos, served at /uploads/... (outside the api/v1 prefix)
  mkdirSync(UPLOADS_DIR, { recursive: true });
  app.useStaticAssets(UPLOADS_DIR, {
    prefix: '/uploads/',
    maxAge: '30d',
    setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
  });

  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Global serialization interceptor to exclude sensitive fields
  app.useGlobalInterceptors(
    new I18nInterceptor(),
    new ClassSerializerInterceptor(app.get(Reflector)),
  );
  // French is the API's reference language; English when Accept-Language: en
  app.useGlobalFilters(new I18nExceptionFilter());

  // Global prefix for all routes
  app.setGlobalPrefix('api/v1', {
    // App-link files and the /l/* landing pages live at the domain root.
    exclude: ['.well-known/assetlinks.json', '.well-known/apple-app-site-association', 'l/:kind/:id'],
  });

  // Swagger API Documentation
  const config = new DocumentBuilder()
    .setTitle('Pariose ChurchNow API')
    .setDescription('REST API for church management system - Pariose ChurchNow')
    .setVersion('1.0')
    .addTag('Authentication', 'User authentication and authorization')
    .addTag('Users', 'User management')
    .addTag('Roles', 'Role management (Super Admin only)')
    .addTag('Dashboard', 'Dashboard statistics and analytics')
    .addTag('Ecclesiastical Units', 'Church units and parishes management')
    .addTag('Celebrations', 'Mass schedules and liturgical celebrations')
    .addTag('Activities', 'Parish activities and events')
    .addTag('Announcements', 'Parish announcements and notices')
    .addTag('Confessions', 'Confession schedules')
    .addTag('Holy Places', 'Holy places and chapels management')
    .addTag('Sacred Objects', 'Sacred objects inventory management')
    .addTag('Languages', 'Liturgical languages management')
    .addTag('Readings', 'Daily readings from AELF (monthly cache)')
    .addTag('Subscriptions', 'Paid parish subscriptions (3 plans)')
    .addTag('Payments', 'MTN Mobile Money / Orange Money payments')
    .addTag('Favorites', 'Synced favorites')
    .addTag('QR codes & links', 'QR codes and deep links')
    .addTag('Uploads', 'Photo uploads')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter JWT token',
        in: 'header',
      },
      'JWT-auth',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'Pariose ChurchNow API Documentation',
    customCss: '.swagger-ui .topbar { display: none }',
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);

  console.log(`🚀 Application is running on: http://localhost:${port}/api/v1`);
  console.log(`📚 API Documentation: http://localhost:${port}/api/docs`);
  console.log(`📝 Logs directory: logs/`);
}
bootstrap();
