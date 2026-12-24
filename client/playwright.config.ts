import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(clientDirectory, '..');
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 2 : undefined,
  reporter: ci
    ? [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]
    : 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome']
  },
  webServer: [
    {
      command: 'npm run start:server',
      cwd: repositoryRoot,
      url: 'http://127.0.0.1:5000/api/health/live',
      reuseExistingServer: !ci,
      timeout: 120_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: '5000',
        MONGODB_URI: process.env.E2E_MONGODB_URI || 'mongodb://127.0.0.1:27017/pulsewatch_e2e',
        REDIS_URL: process.env.E2E_REDIS_URL || 'redis://127.0.0.1:6379',
        RATE_LIMIT_MEMORY_FALLBACK: 'true',
        CLIENT_URL: 'http://127.0.0.1:5173',
        PUBLIC_APP_URL: 'http://127.0.0.1:5173',
        JWT_SECRET: 'pulsewatch-e2e-jwt-secret-at-least-32-bytes-long',
        ALERT_ENCRYPTION_KEY: 'pulsewatch-e2e-alert-encryption-key-32-bytes'
      }
    },
    {
      command: 'npm run dev --workspace pulsewatch-client -- --host 127.0.0.1',
      cwd: repositoryRoot,
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !ci,
      timeout: 120_000,
      env: { ...process.env, VITE_API_URL: 'http://127.0.0.1:5000/api' }
    }
  ]
});
