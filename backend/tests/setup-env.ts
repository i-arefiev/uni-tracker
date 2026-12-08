import { resolveTestDatabaseUrl, TEST_UPLOAD_DIR } from './test-env.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;
process.env.MAX_FILE_SIZE_MB = '1';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ALLOW_REGISTRATION = 'true';
process.env.LOG_LEVEL = 'silent';
process.env.NOTIFICATIONS_CRON_ENABLED = 'false';
process.env.NOTIFY_HOUR = '9';
