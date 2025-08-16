import { Injectable } from '@nestjs/common';
type Provider = 'turnstile' | 'hcaptcha';
@Injectable()
export class CaptchaService {
  private provider: Provider = (process.env.CAPTCHA_PROVIDER as Provider) ?? 'turnstile';
  async verify(token: string, remoteIp?: string): Promise<boolean> {
    if (!token) return false;
    const secret = this.provider === 'turnstile' ? process.env.TURNSTILE_SECRET_KEY : process.env.HCAPTCHA_SECRET_KEY;
    if (!secret) return false;
    const endpoint =
      this.provider === 'turnstile'
        ? 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
        : 'https://hcaptcha.com/siteverify';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, ...(remoteIp ? { remoteip: remoteIp } : {}) }),
    });
    const json = (await res.json()) as { success?: boolean };
    return Boolean(json.success);
  }
}
