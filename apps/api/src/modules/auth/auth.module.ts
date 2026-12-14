import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { TokensService } from './tokens.service.js';
import { MailService } from '../../common/mail.service.js';
import { AppLinks } from '../../common/app-links.js';
import { LinksController } from './links.controller.js';
import { BrandController } from './brand.controller.js';
import { AppVersionController } from './app-version.controller.js';
import { LoginThrottleService } from './login-throttle.service.js';
import { EmailChangeService } from './email-change.service.js';
import { EmailChangeLinksController } from './email-change-links.controller.js';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController, LinksController, EmailChangeLinksController, BrandController, AppVersionController],
  providers: [AuthService, TokensService, LoginThrottleService, EmailChangeService, MailService, AppLinks],
  exports: [AuthService, TokensService, MailService, AppLinks, JwtModule],
})
export class AuthModule {}
