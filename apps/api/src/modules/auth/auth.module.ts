import { Module } from '@nestjs/common';

import { UsersModule } from '../users';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { RefreshTokenRepository } from './refresh-token.repository';
import { TokenService } from './token.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, TokenService, RefreshTokenRepository],
  // For the authentication guard, which the app module applies.
  exports: [TokenService],
})
export class AuthModule {}
