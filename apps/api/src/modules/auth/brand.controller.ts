import { Controller, Get, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/auth.js';
import { EMAIL_LOGO_PNG } from '../../common/brand-assets.js';

/** Brand images that emails load from this API. */
@Controller('brand')
export class BrandController {
  @Public()
  @SkipThrottle()
  @Get('email-logo.png')
  emailLogo(@Res() res: Response): void {
    res
      .status(200)
      // Helmet sends same-origin by default, which stops webmail from showing the image.
      .set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' })
      .send(EMAIL_LOGO_PNG);
  }
}
