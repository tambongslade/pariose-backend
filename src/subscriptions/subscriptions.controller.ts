import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { User } from '../users/entities/user.entity';
import { SubscriptionsService } from './subscriptions.service';
import { PaymentsService } from './payments.service';
import {
  CheckoutDto,
  CreatePlanDto,
  PayIntentionDto,
  QueryPaymentsDto,
  QuerySubscriptionsDto,
  SimulatePaymentDto,
  UpdatePlanDto,
} from './dto/subscription.dto';

@ApiTags('Subscriptions')
@ApiBearerAuth('JWT-auth')
@Controller('subscriptions')
@UseGuards(JwtAuthGuard)
export class SubscriptionsController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly payments: PaymentsService,
  ) {}

  @Get('plans')
  @Public()
  @ApiOperation({ summary: 'Active subscription plans (Hebdomadaire / Mensuel / Annuel)' })
  plans() {
    return this.subscriptions.listPlans();
  }

  @Get('plans/all')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'All plans including inactive (admin)' })
  allPlans() {
    return this.subscriptions.listPlans(true);
  }

  @Post('plans')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  createPlan(@Body() dto: CreatePlanDto) {
    return this.subscriptions.createPlan(dto);
  }

  @Patch('plans/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  updatePlan(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePlanDto) {
    return this.subscriptions.updatePlan(id, dto);
  }

  @Get('me')
  @ApiOperation({ summary: "Current user's subscriptions with status and days left" })
  mine(@GetUser() user: User) {
    return this.subscriptions.mySubscriptions(user.code);
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Start a paid subscription: returns a pending payment to poll' })
  checkout(@GetUser() user: User, @Body() dto: CheckoutDto) {
    return this.payments.checkoutSubscription(user, dto);
  }

  @Get('stats')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN', 'PRIEST', 'DEACON')
  stats() {
    return this.subscriptions.stats();
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN', 'PRIEST', 'DEACON')
  @ApiOperation({ summary: 'All subscriptions (admin)' })
  findAll(@Query() q: QuerySubscriptionsDto) {
    return this.subscriptions.findAll(q);
  }
}

@ApiTags('Payments')
@ApiBearerAuth('JWT-auth')
@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('intention')
  @Public()
  @ApiOperation({ summary: 'Pay the offering of a mass intention (login optional)' })
  payIntention(@GetUser() user: User | undefined, @Body() dto: PayIntentionDto) {
    return this.payments.payIntention(user, dto);
  }

  @Get('me')
  @ApiOperation({ summary: "Current user's payments" })
  mine(@GetUser() user: User) {
    return this.payments.mine(user.code);
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN', 'PRIEST', 'DEACON')
  @ApiOperation({ summary: 'All payments (admin)' })
  findAll(@Query() q: QueryPaymentsDto) {
    return this.payments.findAll(q);
  }

  @Post('callback/mtn')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'MTN MoMo webhook' })
  mtnCallback(@Body() body: any) {
    return this.payments.mtnCallback(body);
  }

  @Post('callback/orange')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'Orange Money webhook' })
  orangeCallback(@Body() body: any) {
    return this.payments.orangeCallback(body);
  }

  @Get('return')
  @Public()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiOperation({ summary: 'Landing page after the Orange Money web payment' })
  returnPage() {
    return `<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paroisse Connect</title><body style="font-family:sans-serif;text-align:center;padding:48px 16px">
<h2>Merci !</h2><p>Vous pouvez retourner dans l'application Paroisse Connect.</p></body></html>`;
  }

  @Get(':reference')
  @Public()
  @ApiOperation({ summary: 'Payment status (polls the operator while pending)' })
  status(
    @Param('reference', new ParseUUIDPipe()) reference: string,
    @GetUser() user: User | undefined,
  ) {
    return this.payments.status(reference, user);
  }

  @Post(':reference/simulate')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'Simulation mode only: confirm or fail a pending payment' })
  simulate(
    @Param('reference', new ParseUUIDPipe()) reference: string,
    @GetUser() user: User | undefined,
    @Body() dto: SimulatePaymentDto,
  ) {
    return this.payments.simulate(reference, user, dto.success ?? true);
  }
}
