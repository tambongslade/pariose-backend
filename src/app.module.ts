import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { RequestLoggerMiddleware } from './common/logging/request-logger.middleware';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { getDatabaseConfig } from './config/database.config';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { LanguagesModule } from './languages/languages.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { EcclesiasticalUnitsModule } from './ecclesiastical-units/ecclesiastical-units.module';
import { CelebrationsModule } from './celebrations/celebrations.module';
import { ActivitiesModule } from './activities/activities.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { ConfessionsModule } from './confessions/confessions.module';
import { HolyPlacesModule } from './holy-places/holy-places.module';
import { SacredObjectsModule } from './sacred-objects/sacred-objects.module';
import { ScheduleModule } from '@nestjs/schedule';
import { MessagingModule } from './messaging/messaging.module';
import { ReadingsModule } from './readings/readings.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { FavoritesModule } from './favorites/favorites.module';
import { LinksModule } from './links/links.module';
import { UploadsModule } from './uploads/uploads.module';
import { AuditModule } from './audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        getDatabaseConfig(configService),
    }),
    AuthModule,
    UsersModule,
    RolesModule,
    LanguagesModule,
    DashboardModule,
    EcclesiasticalUnitsModule,
    CelebrationsModule,
    ActivitiesModule,
    AnnouncementsModule,
    ConfessionsModule,
    HolyPlacesModule,
    SacredObjectsModule,
    ScheduleModule.forRoot(),
    MessagingModule,
    ReadingsModule,
    SubscriptionsModule,
    FavoritesModule,
    LinksModule,
    UploadsModule,
    AuditModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Access log for every API request (see logs/requests.log).
    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
