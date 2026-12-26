import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const serverDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseEnvironment = {
  NODE_ENV: 'production',
  DOTENV_CONFIG_PATH: '/dev/null',
  CLIENT_URL: 'https://app.example.com',
  PUBLIC_APP_URL: 'https://app.example.com',
  JWT_SECRET: 'jwt-secret-unique-value-'.padEnd(64, 'x'),
  ALERT_ENCRYPTION_KEY: 'alert-encryption-unique-value-'.padEnd(64, 'y'),
  OPS_API_KEY: 'ops-api-unique-value-'.padEnd(64, 'z'),
  REDIS_URL: 'rediss://redis.example.com:6380/0',
  RATE_LIMIT_MEMORY_FALLBACK: 'false'
};

function loadConfig(overrides = {}) {
  return spawnSync(
    process.execPath,
    ['--import', 'tsx', '--input-type=module', '-e', "await import('./src/config/env.js')"],
    {
      cwd: serverDirectory,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, ...baseEnvironment, ...overrides },
      encoding: 'utf8'
    }
  );
}

describe('production environment safety checks', () => {
  it('accepts unique keys, HTTPS origins and TLS Redis', () => {
    const result = loadConfig();
    expect(result.status).toBe(0);
  });

  it('rejects process-local rate limiting in production', () => {
    const result = loadConfig({ RATE_LIMIT_MEMORY_FALLBACK: 'true' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/RATE_LIMIT_MEMORY_FALLBACK/);
  });

  it('rejects known placeholder secrets', () => {
    const result = loadConfig({
      JWT_SECRET: 'replace-this-with-a-long-random-secret-at-least-32-characters'
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/JWT_SECRET/);
  });

  it('rejects non-TLS Redis URLs', () => {
    const result = loadConfig({ REDIS_URL: 'redis://redis.example.com:6379' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/rediss/);
  });

  it('rejects ALLOW_LOCALHOST_TARGETS in production', () => {
    const result = loadConfig({ ALLOW_LOCALHOST_TARGETS: 'true' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/ALLOW_LOCALHOST_TARGETS/);
  });
});
