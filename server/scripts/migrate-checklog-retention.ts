import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';

const INDEX_NAME = 'checkedAt_1';
const RETENTION_SECONDS = 35 * 24 * 60 * 60;

try {
  await connectDB();
  mongoose.set('autoIndex', false);
  const CheckLog = (await import('../src/models/CheckLog.js')).default;
  const collectionName = CheckLog.collection.collectionName;
  const db = CheckLog.db.db;
  if (!db) throw new Error('MongoDB database handle is unavailable');
  const exists = await db.listCollections({ name: collectionName }).hasNext();
  if (!exists) await CheckLog.createCollection();

  const collection = CheckLog.collection;
  const indexes = await collection.indexes();
  const ttl = indexes.find(
    (index) =>
      index.name === INDEX_NAME ||
      (index.key?.checkedAt === 1 && index.expireAfterSeconds !== undefined)
  );
  if (ttl) {
    if (ttl.expireAfterSeconds === RETENTION_SECONDS) {
      console.info(`CheckLog retention already set to ${RETENTION_SECONDS} seconds.`);
    } else {
      if (ttl.name) await collection.dropIndex(ttl.name);
      await collection.createIndex(
        { checkedAt: 1 },
        { name: INDEX_NAME, expireAfterSeconds: RETENTION_SECONDS }
      );
      console.info(`Updated CheckLog retention to ${RETENTION_SECONDS} seconds (35 days).`);
    }
  } else {
    await collection.createIndex(
      { checkedAt: 1 },
      { name: INDEX_NAME, expireAfterSeconds: RETENTION_SECONDS }
    );
    console.info(`Created CheckLog TTL index for ${RETENTION_SECONDS} seconds.`);
  }
  console.info(
    'Migration complete. Existing documents already deleted by the prior 7-day TTL cannot be recovered.'
  );
} catch (error) {
  console.error('CheckLog retention migration failed:', error);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
