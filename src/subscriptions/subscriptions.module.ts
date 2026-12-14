import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscription } from './entities/subscription.entity';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import { Payment } from './entities/payment.entity';
import { SubscriptionsService } from './subscriptions.service';
import { PaymentsService } from './payments.service';
import { PaymentsController, SubscriptionsController } from './subscriptions.controller';
import { EcclesiasticalUnit } from '../ecclesiastical-units/entities/ecclesiastical-unit.entity';
import { MassIntention } from '../celebrations/entities/mass-intention.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Subscription, SubscriptionPlan, Payment, EcclesiasticalUnit, MassIntention]),
  ],
  controllers: [SubscriptionsController, PaymentsController],
  providers: [SubscriptionsService, PaymentsService],
  exports: [SubscriptionsService, PaymentsService],
})
export class SubscriptionsModule {}
