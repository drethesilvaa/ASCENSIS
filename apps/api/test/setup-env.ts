// Runs in every test worker before any application module is imported.
import 'dotenv/config';
import { inject } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.EDITION ??= 'fantasy';
process.env.DATABASE_URL = inject('databaseUrl');
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123456789';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-0123456789';
process.env.PUSH_ENABLED = 'false';
