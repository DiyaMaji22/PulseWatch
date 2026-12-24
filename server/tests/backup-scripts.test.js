import { afterEach, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tempDirectories = [];

function createFixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsewatch-backup-test-'));
  tempDirectories.push(directory);
  const bin = path.join(directory, 'bin');
  fs.mkdirSync(bin);
  const tool = path.join(bin, 'mongo-tool-mock');
  fs.writeFileSync(
    tool,
    `#!/bin/sh
set -eu
printf '%s\\n' "$@" > "$ARGS_CAPTURE"
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--config" ]; then
    CONFIG_PATH="$2"
    cp "$CONFIG_PATH" "$CONFIG_CAPTURE"
    stat -c '%a' "$CONFIG_PATH" > "$CONFIG_MODE_CAPTURE"
    shift 2
    continue
  fi
  case "$1" in
    --archive=*) : > "${'${1#--archive=}'}" ;;
  esac
  shift
done
`
  );
  fs.chmodSync(tool, 0o755);
  fs.symlinkSync(tool, path.join(bin, 'mongodump'));
  fs.symlinkSync(tool, path.join(bin, 'mongorestore'));
  return {
    directory,
    bin,
    backupDir: path.join(directory, 'backups'),
    argsCapture: path.join(directory, 'args.txt'),
    configCapture: path.join(directory, 'config.yml'),
    configModeCapture: path.join(directory, 'config-mode.txt')
  };
}

function runScript(script, fixture, extraEnv = {}, args = []) {
  return spawnSync('bash', [path.join(root, script), ...args], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${fixture.bin}${path.delimiter}${process.env.PATH || ''}`,
      ARGS_CAPTURE: fixture.argsCapture,
      CONFIG_CAPTURE: fixture.configCapture,
      CONFIG_MODE_CAPTURE: fixture.configModeCapture,
      ...extraEnv
    }
  });
}

afterEach(() => {
  for (const directory of tempDirectories.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
});

describe('MongoDB backup and restore scripts', () => {
  const uri = 'mongodb://pulse-user:p%40ssword@127.0.0.1:27017/pulsewatch?authSource=admin';

  it('stores backup connection details in a mode-600 temporary config, not argv', () => {
    const fixture = createFixture();
    const result = runScript('ops/backup-mongodb.sh', fixture, {
      MONGODB_URI: uri,
      BACKUP_DIR: fixture.backupDir,
      TMPDIR: fixture.directory
    });
    expect(result.status).toBe(0);
    const args = fs.readFileSync(fixture.argsCapture, 'utf8');
    expect(args).toContain('--config');
    expect(args).not.toContain('p%40ssword');
    expect(fs.readFileSync(fixture.configCapture, 'utf8')).toBe(`uri: "${uri}"\n`);
    expect(fs.readFileSync(fixture.configModeCapture, 'utf8').trim()).toBe('600');
    const configPath = args.split(/\r?\n/)[1];
    expect(fs.existsSync(configPath)).toBe(false);
    expect(fs.readdirSync(fixture.backupDir)).toHaveLength(1);
  });

  it('requires explicit restore acknowledgement before invoking mongorestore', () => {
    const fixture = createFixture();
    const archive = path.join(fixture.directory, 'existing.archive.gz');
    fs.writeFileSync(archive, 'fixture');
    const result = runScript(
      'ops/restore-mongodb.sh',
      fixture,
      {
        MONGODB_URI: uri,
        TMPDIR: fixture.directory
      },
      [archive]
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/CONFIRM_RESTORE=YES/);
    expect(fs.existsSync(fixture.argsCapture)).toBe(false);
  });

  it('uses the protected config for an acknowledged restore', () => {
    const fixture = createFixture();
    const archive = path.join(fixture.directory, 'existing.archive.gz');
    fs.writeFileSync(archive, 'fixture');
    const result = runScript(
      'ops/restore-mongodb.sh',
      fixture,
      {
        MONGODB_URI: uri,
        CONFIRM_RESTORE: 'YES',
        TMPDIR: fixture.directory
      },
      [archive]
    );
    expect(result.status).toBe(0);
    const args = fs.readFileSync(fixture.argsCapture, 'utf8');
    expect(args).not.toContain('p%40ssword');
    expect(fs.readFileSync(fixture.configCapture, 'utf8')).toBe(`uri: "${uri}"\n`);
    expect(fs.readFileSync(fixture.configModeCapture, 'utf8').trim()).toBe('600');
  });
});
