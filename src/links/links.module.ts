import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LinksService } from './links.service';
import { LinksRootController, QrController } from './links.controller';
import { EcclesiasticalUnit } from '../ecclesiastical-units/entities/ecclesiastical-unit.entity';
import { Activity } from '../activities/entities/activity.entity';
import { Celebration } from '../celebrations/entities/celebration.entity';

@Module({
  imports: [TypeOrmModule.forFeature([EcclesiasticalUnit, Activity, Celebration])],
  controllers: [QrController, LinksRootController],
  providers: [LinksService],
  exports: [LinksService],
})
export class LinksModule {}
