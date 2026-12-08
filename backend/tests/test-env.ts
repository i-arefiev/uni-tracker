import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Resolves the database used by the integration tests.
 * Priority: TEST_DATABASE_URL, then DATABASE_URL with "_test" appended to the database name.
 * Tests write data, so as a safety net the database name must contain "test".
 */
export function resolveTestDatabaseUrl(): string {
  const envFile = path.resolve(import.meta.dirname, '../.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  let url = process.env.TEST_DATABASE_URL;
  if (!url && process.env.DATABASE_URL) {
    const parsed = new URL(process.env.DATABASE_URL);
    parsed.pathname = `${parsed.pathname.replace(/^\//, '')}_test`;
    url = parsed.toString();
  }
  if (!url) {
    throw new Error(
      'Set TEST_DATABASE_URL (or DATABASE_URL) to run the integration tests — see README.md',
    );
  }
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!dbName.includes('test')) {
    throw new Error(
      `Refusing to run tests against "${dbName}": the database name must contain "test"`,
    );
  }
  return url;
}

export const TEST_UPLOAD_DIR = path.resolve(import.meta.dirname, '../test-uploads');
