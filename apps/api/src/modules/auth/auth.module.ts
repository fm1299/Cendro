import { Module } from '@nestjs/common';

import { UsersModule } from '../users';
import { AccountController } from './account.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetRepository } from './password-reset.repository';
import { PasswordResetService } from './password-reset.service';
import { PasswordService } from './password.service';
import { RefreshTokenRepository } from './refresh-token.repository';
import { TokenService } from './token.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController, AccountController],
  providers: [
    AuthService,
    PasswordService,
    PasswordResetRepository,
    PasswordResetService,
    TokenService,
    RefreshTokenRepository,
  ],
  // For the authentication guard, which the app module applies.
  exports: [TokenService],
})
export class AuthModule {}
