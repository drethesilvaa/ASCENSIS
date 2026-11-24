// Runs in every test worker before any application module is imported.
import 'dotenv/config';
import { inject } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.EDITION ??= 'fantasy';
process.env.DATABASE_URL = inject('databaseUrl');
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123456789';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret-0123456789';
process.env.EDITION_TRANSFER_SECRET ??= 'test-edition-transfer-secret-0123456789abcdef';
process.env.PUSH_ENABLED = 'false';
// Never deliver real email from tests, even if .env holds a real Resend key.
process.env.RESEND_API_KEY = '';
process.env.PUBLIC_API_URL = 'https://api.example.test';
process.env.REVENUECAT_WEBHOOK_SECRET = 'Bearer test-revenuecat-webhook-secret';
process.env.REVENUECAT_SECRET_KEY = 'sk_test_revenuecat_secret_key';
process.env.REVENUECAT_API_URL = 'https://revenuecat.example.test/v1';
