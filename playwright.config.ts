import dotenv from 'dotenv';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const testDbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
const sessionSecret = process.env.SESSION_SECRET ?? 'e2e_test_secret_at_least_32_characters_long';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npx tsx apps/api/src/server.ts',
      url: 'http://localhost:4000/api/health',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: '4000',
        WEB_ORIGIN: 'http://localhost:5173',
        DATABASE_URL: testDbUrl,
        SESSION_SECRET: sessionSecret,
      },
    },
    {
      command: 'npm --workspace=@tracker/web run dev -- --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
