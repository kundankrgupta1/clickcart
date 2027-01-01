import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

/**
 * Fixed-window request counter kept in memory (one API process). Guards the public auth routes
 * (login, OTP request and check, password reset, onboarding) against guessing and flooding.
 * Per-address limits that must hold across restarts and processes are counted in the database
 * by OtpService; this adds a per-IP ceiling on top.
 */
@Injectable()
export class RateLimiterService {
  private readonly windows = new Map<string, { start: number; count: number }>();
  private lastSweep = Date.now();

  /** Counts one request for `key`; throws 429 once `limit` is passed within `windowMs`. */
  hit(key: string, limit: number, windowMs: number, message = 'Too many attempts. Please wait a few minutes and try again.', now = Date.now()) {
    this.sweep(now);
    const w = this.windows.get(key);
    if (!w || now - w.start >= windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      return;
    }
    w.count++;
    if (w.count > limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((w.start + windowMs - now) / 1000));
      throw new HttpException({ message, retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  reset(key: string) {
    this.windows.delete(key);
  }

  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [k, w] of this.windows) if (now - w.start > 3_600_000) this.windows.delete(k);
  }
}
