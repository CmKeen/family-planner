import { defineConfig, devices } from '@playwright/test';

const DB_PORT = 5433;
const APP_PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: { baseURL: `http://localhost:${APP_PORT}`, ...devices['Pixel 7'] },
  webServer: [
    {
      command: 'npx tsx e2e/db-server.ts',
      port: DB_PORT,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { E2E_DB_PORT: String(DB_PORT) },
    },
    {
      command: `npx next dev --port ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/manifest.webmanifest`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        DATABASE_URL: `postgres://postgres@127.0.0.1:${DB_PORT}/postgres`,
        CRON_SECRET: 'e2e-secret',
        APP_URL: `http://localhost:${APP_PORT}`,
        PG_POOL_MAX: '4',
      },
    },
  ],
});
