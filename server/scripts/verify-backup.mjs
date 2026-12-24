import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import mongoose from 'mongoose';

export function createVerificationUri(sourceUri, databaseName) {
  const parsed = new URL(sourceUri);
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol))
    throw new Error('MONGODB_URI must use mongodb:// or mongodb+srv://');
  parsed.pathname = `/${databaseName}`;
  return parsed.toString();
}

function yamlQuote(value) {
  return JSON.stringify(value);
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `${command} failed${signal ? ` with signal ${signal}` : ` with exit code ${code}`}`
          )
        );
    });
  });
}

export async function verifyBackup({ uri, archive, restoreTool = 'mongorestore' }) {
  if (!uri) throw new Error('MONGODB_URI is required');
  if (!archive) throw new Error('BACKUP_ARCHIVE is required');
  await fs.access(archive);
  const source = new URL(uri);
  const sourceDatabase = decodeURIComponent(
    source.pathname.replace(/^\/+/, '').split('/')[0] || ''
  );
  if (!sourceDatabase)
    throw new Error(
      'MONGODB_URI must include a database name so the archive namespace can be mapped safely'
    );

  const verificationDatabase = `pulsewatch_restore_verify_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const verificationUri = createVerificationUri(uri, verificationDatabase);
  const configPath = path.join(
    os.tmpdir(),
    `pulsewatch-restore-verify-${crypto.randomBytes(12).toString('hex')}.yaml`
  );
  let connected = false;
  let restoreStarted = false;
  let result;

  try {
    await fs.writeFile(configPath, `uri: ${yamlQuote(verificationUri)}\n`, {
      mode: 0o600,
      flag: 'wx'
    });
    await fs.chmod(configPath, 0o600);
    restoreStarted = true;
    await run(restoreTool, [
      '--config',
      configPath,
      `--archive=${path.resolve(archive)}`,
      '--gzip',
      `--nsFrom=${sourceDatabase}.*`,
      `--nsTo=${verificationDatabase}.*`,
      '--drop',
      '--stopOnError'
    ]);
    await mongoose.connect(verificationUri, { serverSelectionTimeoutMS: 10000 });
    connected = true;
    const collections = await mongoose.connection.db
      .listCollections({}, { nameOnly: true })
      .toArray();
    await mongoose.connection.db.command({ dbStats: 1 });
    result = { verificationDatabase, collectionCount: collections.length };
  } finally {
    // mongorestore can fail after creating some collections. Connect to the
    // isolated target even on failure so a partial restore is not left behind.
    if (!connected && restoreStarted) {
      try {
        await mongoose.connect(verificationUri, { serverSelectionTimeoutMS: 5000 });
        connected = true;
      } catch {
        // Preserve the original restore/verification failure. The verification
        // namespace is unique and can be cleaned up operationally if MongoDB
        // itself is unavailable during cleanup.
      }
    }
    if (connected) {
      try {
        await mongoose.connection.db.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    }
    await fs.rm(configPath, { force: true });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await verifyBackup({
      uri: process.env.MONGODB_URI,
      archive: process.env.BACKUP_ARCHIVE
    });
    console.info(
      `Backup restore verified in isolated database; ${result.collectionCount} collection(s) restored. Temporary database removed.`
    );
  } catch (error) {
    console.error(`Backup verification failed: ${error.message}`);
    process.exitCode = 1;
  }
}
