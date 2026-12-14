import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { IsNull, MoreThan, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { PasswordReset } from './entities/password-reset.entity';
import { ForgotPasswordDto, ResetPasswordDto, VerifyResetCodeDto } from './dto/password-reset.dto';
import { MessagingService } from '../messaging/messaging.service';
import { Lang, translate } from '../common/i18n/messages';

const RESET_CODE_TTL_MINUTES = 15;
const RESET_MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(PasswordReset)
    private readonly resetRepository: Repository<PasswordReset>,
    private readonly jwtService: JwtService,
    private readonly messaging: MessagingService,
    private readonly config: ConfigService,
  ) {}

  // ------------------------------------------------------------------ helpers

  private static isEmail(value: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  private static normalizePhone(value: string) {
    return value.replace(/[\s.\-()]/g, '');
  }

  /** Find a user by email (case-insensitive), username, or phone (contact_1). */
  private async findByIdentifier(identifier: string, withRoles = false) {
    const id = identifier.trim();
    const qb = this.userRepository.createQueryBuilder('user');
    if (withRoles) {
      qb.leftJoinAndSelect('user.roles', 'roles').leftJoinAndSelect(
        'roles.permissions',
        'permissions',
      );
    }
    qb.where('LOWER(user.email) = LOWER(:id)', { id })
      .orWhere('user.username = :id', { id })
      .orWhere(
        "REGEXP_REPLACE(COALESCE(user.contact_1, ''), '[\\s.()-]', '', 'g') = :phone",
        { phone: AuthService.normalizePhone(id) },
      );
    return qb.getOne();
  }

  // ------------------------------------------------------------- register / login

  async register(registerDto: RegisterDto) {
    const email = registerDto.email?.trim().toLowerCase();
    const username = registerDto.username?.trim() || email!;

    const usernameTaken = await this.userRepository.findOne({ where: { username } });
    if (usernameTaken) {
      throw new ConflictException('Username already exists');
    }
    if (email) {
      const emailTaken = await this.userRepository
        .createQueryBuilder('u')
        .where('LOWER(u.email) = :email', { email })
        .getExists();
      if (emailTaken) throw new ConflictException('Email already exists');
    }

    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    const userRole = await this.roleRepository.findOne({ where: { libelle: 'USER' } });
    if (!userRole) {
      throw new NotFoundException('Default USER role not found');
    }

    const user = this.userRepository.create({
      ...registerDto,
      username,
      email,
      password: hashedPassword,
      roles: [userRole],
    });
    const savedUser = await this.userRepository.save(user);
    const tokens = await this.generateTokens(savedUser);
    const { password, ...userWithoutPassword } = savedUser;
    return { user: userWithoutPassword, ...tokens };
  }

  async login(loginDto: LoginDto) {
    const identifier = loginDto.identifier ?? loginDto.username;
    if (!identifier) throw new UnauthorizedException('Invalid credentials');

    const user = await this.findByIdentifier(identifier, true);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const isPasswordValid = await bcrypt.compare(loginDto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const tokens = await this.generateTokens(user);
    const { password, ...userWithoutPassword } = user;
    return { user: userWithoutPassword, ...tokens };
  }

  async validateUser(userId: number): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { code: userId },
      relations: ['roles', 'roles.permissions'],
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user;
  }

  async refreshToken(userId: number) {
    const user = await this.validateUser(userId);
    return this.generateTokens(user);
  }

  private async generateTokens(user: User) {
    const payload = {
      sub: user.code,
      username: user.username,
      roles: user.roles?.map((role) => role.libelle) || [],
    };
    const accessToken = this.jwtService.sign(payload);
    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 86400, // 24 hours in seconds
    };
  }

  // ------------------------------------------------------------ password reset

  /**
   * Sends a 6-digit code by email or SMS. Always answers the same way so the
   * endpoint can't be used to discover which accounts exist.
   */
  async forgotPassword(dto: ForgotPasswordDto, lang: Lang = 'fr') {
    const generic = {
      message:
        'Si un compte correspond, un code de réinitialisation a été envoyé.',
      expires_in_minutes: RESET_CODE_TTL_MINUTES,
    };

    const user = await this.findByIdentifier(dto.identifier);
    if (!user) return generic;

    const channel: 'EMAIL' | 'SMS' =
      dto.channel ?? (AuthService.isEmail(dto.identifier) ? 'EMAIL' : 'SMS');
    const destination = channel === 'EMAIL' ? user.email : user.contact_1;
    if (!destination) {
      this.logger.warn(`Reset requested for user ${user.code} but no ${channel} destination`);
      return generic;
    }

    // Invalidate previous unused codes
    await this.resetRepository.update(
      { code_utilisateur: user.code, date_utilisation: IsNull() },
      { date_utilisation: new Date() },
    );

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.resetRepository.save(
      this.resetRepository.create({
        code_utilisateur: user.code,
        code_hash: await bcrypt.hash(code, 10),
        canal: channel,
        destination,
        date_expiration: new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60_000),
      }),
    );

    const text = `Paroisse Connect : votre code de réinitialisation est ${code}. Il expire dans ${RESET_CODE_TTL_MINUTES} minutes.`;
    try {
      if (channel === 'EMAIL') {
        await this.messaging.sendEmail(
          destination,
          translate('Réinitialisation de votre mot de passe', lang),
          translate(text, lang),
        );
      } else {
        await this.messaging.sendSms(destination, translate(text, lang));
      }
    } catch (e) {
      this.logger.error(`Failed to send reset code via ${channel}: ${(e as Error).message}`);
    }

    // Development convenience: expose the code when no real channel is configured.
    const channelConfigured =
      channel === 'EMAIL' ? this.messaging.emailConfigured : this.messaging.smsConfigured;
    if (this.config.get('NODE_ENV') === 'development' && !channelConfigured) {
      return { ...generic, channel, dev_code: code };
    }
    return { ...generic, channel };
  }

  private async checkResetCode(identifier: string, code: string) {
    const user = await this.findByIdentifier(identifier);
    const invalid = new BadRequestException('Code invalide ou expiré');
    if (!user) throw invalid;

    const reset = await this.resetRepository.findOne({
      where: {
        code_utilisateur: user.code,
        date_utilisation: IsNull(),
        date_expiration: MoreThan(new Date()),
      },
      order: { date_creation: 'DESC' },
    });
    if (!reset || reset.tentatives >= RESET_MAX_ATTEMPTS) throw invalid;

    const ok = await bcrypt.compare(code, reset.code_hash);
    if (!ok) {
      await this.resetRepository.increment({ code: reset.code }, 'tentatives', 1);
      throw invalid;
    }
    return { user, reset };
  }

  async verifyResetCode(dto: VerifyResetCodeDto) {
    await this.checkResetCode(dto.identifier, dto.code);
    return { valid: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const { user, reset } = await this.checkResetCode(dto.identifier, dto.code);
    await this.userRepository.update(user.code, {
      password: await bcrypt.hash(dto.new_password, 10),
    });
    await this.resetRepository.update(reset.code, { date_utilisation: new Date() });
    return { message: 'Mot de passe réinitialisé avec succès' };
  }
}
