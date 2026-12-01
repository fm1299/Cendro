import {
  type AuthResponse,
  authResponseSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  type RefreshResponse,
  refreshResponseSchema,
  refreshTokenRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
} from '@expenses/shared';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';

import { type AuthenticatedUser, CurrentUser } from '../../common/context/current-user.decorator';
import { Public } from '../../common/context/public.decorator';
import { AuthRateLimit } from '../../common/throttling/rate-limit.decorator';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';

class RegisterDto extends createZodDto(registerRequestSchema) {}
class LoginDto extends createZodDto(loginRequestSchema) {}
class RefreshTokenDto extends createZodDto(refreshTokenRequestSchema) {}
class ForgotPasswordDto extends createZodDto(forgotPasswordRequestSchema) {}
class ResetPasswordDto extends createZodDto(resetPasswordRequestSchema) {}
class AuthResponseDto extends createZodDto(authResponseSchema) {}
class RefreshResponseDto extends createZodDto(refreshResponseSchema) {}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Public()
  @AuthRateLimit()
  @Post('register')
  @ApiCreatedResponse({ type: AuthResponseDto })
  register(@Body() body: RegisterDto): Promise<AuthResponse> {
    return this.auth.register(body);
  }

  @Public()
  @AuthRateLimit()
  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ type: AuthResponseDto })
  login(@Body() body: LoginDto): Promise<AuthResponse> {
    return this.auth.login(body);
  }

  /** Public because the access token has usually expired by now. The refresh token is the credential. */
  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOkResponse({ type: RefreshResponseDto })
  async refresh(@Body() body: RefreshTokenDto): Promise<RefreshResponse> {
    return { tokens: await this.auth.refresh(body.refreshToken) };
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse()
  logout(@CurrentUser() user: AuthenticatedUser, @Body() body: RefreshTokenDto): Promise<void> {
    return this.auth.logout(user.id, body.refreshToken);
  }

  /** Always 202, whether or not there is an account, so that it can't be used to find out who has one. */
  @Public()
  @AuthRateLimit()
  @Post('password/forgot')
  @HttpCode(202)
  @ApiAcceptedResponse()
  async forgotPassword(@Body() body: ForgotPasswordDto): Promise<void> {
    await this.passwordReset.request(body.email);
  }

  @Public()
  @AuthRateLimit()
  @Post('password/reset')
  @HttpCode(204)
  @ApiNoContentResponse()
  resetPassword(@Body() body: ResetPasswordDto): Promise<void> {
    return this.passwordReset.reset(body.token, body.newPassword);
  }
}
