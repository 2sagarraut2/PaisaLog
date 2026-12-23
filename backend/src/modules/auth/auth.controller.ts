import { Body, Controller, Get, HttpCode, Ip, NotFoundException, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto, RefreshDto, RegisterDto } from './auth.dto';
import { JwtAuthGuard, Public } from './jwt-auth.guard';
import { CurrentUser, InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

@ApiTags('auth')
@ApiBearerAuth()
@Controller('v1/auth')
@UseGuards(JwtAuthGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @InjectPrisma() private readonly prisma: Prisma,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // ≤10 registration attempts/min/IP
  @Post('register')
  register(@Body() dto: RegisterDto, @Ip() ip: string) {
    return this.auth.register({ ...dto, ip });
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // brute-force cap on login
  @Post('login')
  login(@Body() dto: LoginDto, @Ip() ip: string, @Req() req: { headers: { 'user-agent'?: string } }) {
    return this.auth.login({ ...dto, ip, userAgent: req.headers['user-agent'] });
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @HttpCode(200)
  @Post('logout')
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Get('me')
  async me(@CurrentUser() user: { userId: string }) {
    const dbUser = await this.prisma.user.findFirst({ where: { id: user.userId, deletedAt: null } });
    if (!dbUser) throw new NotFoundException('User not found');
    return { id: dbUser.id, email: dbUser.email, name: dbUser.name };
  }
}
