import { ttlToSeconds, validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
  EDITION_TRANSFER_SECRET: 'c'.repeat(40),
  RESEND_API_KEY: 're_test-key',
  PUBLIC_API_URL: 'https://api.example',
};

describe('environment validation', () => {
  it('applies defaults', () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 3333, PUSH_ENABLED: false, PUSH_DAILY_LIMIT: 4, JWT_ACCESS_TTL: '15m' });
  });

  it('refuses to start without a database or with short secrets', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('takes the public API address from Render, and requires https in production', () => {
    expect(validateEnv({ ...base, PUBLIC_API_URL: undefined, RENDER_EXTERNAL_URL: 'https://ascensis-api.onrender.com' }).PUBLIC_API_URL).toBe('https://ascensis-api.onrender.com');
    expect(validateEnv({ ...base, PUBLIC_API_URL: 'https://api.example', RENDER_EXTERNAL_URL: 'https://other.example' }).PUBLIC_API_URL).toBe('https://api.example');
    const prod = { ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' };
    expect(() => validateEnv({ ...prod, PUBLIC_API_URL: undefined })).toThrow(/PUBLIC_API_URL/);
    expect(() => validateEnv({ ...prod, PUBLIC_API_URL: 'http://api.example' })).toThrow(/PUBLIC_API_URL/);
    expect(() => validateEnv({ ...base, APP_SCHEME: 'ascensis://' })).toThrow(/APP_SCHEME/);
  });

  it('is stricter in production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(/CORS_ORIGINS/);
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example', JWT_ACCESS_SECRET: 'change-me-'.padEnd(40, 'x') })).toThrow(/placeholder/);
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example', JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET })).toThrow(/must differ/);
    expect(validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' }).NODE_ENV).toBe('production');
    expect(() => validateEnv({ ...base, EDITION_TRANSFER_SECRET: undefined, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' })).toThrow(/EDITION_TRANSFER_SECRET/);
    expect(() => validateEnv({ ...base, RESEND_API_KEY: undefined, NODE_ENV: 'production', CORS_ORIGINS: 'https://app.example' })).toThrow(/RESEND_API_KEY/);
  });

  it('parses TTLs', () => {
    expect(ttlToSeconds('15m')).toBe(900);
    expect(ttlToSeconds('30d')).toBe(2_592_000);
    expect(ttlToSeconds('45')).toBe(45);
    expect(() => ttlToSeconds('soon')).toThrow();
  });
});
