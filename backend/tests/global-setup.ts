import { execFileSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { resolveTestDatabaseUrl, TEST_UPLOAD_DIR } from './test-env.js';

/**
 * Applies pending migrations to the test database before the suite runs.
 * The database is never wiped: every test registers its own random users and all
 * data is scoped per user, so leftovers from earlier runs do not interfere.
 */
export default async function globalSetup() {
  const databaseUrl = resolveTestDatabaseUrl();
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
  await rm(TEST_UPLOAD_DIR, { recursive: true, force: true });

  return async () => {
    await rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
  };
}
