import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';

interface DuplicateIncidentGroup {
  docs: Array<{ _id: mongoose.Types.ObjectId; startedAt: Date | string }>;
}

const INDEX_NAME = 'monitorId_1_region_1_status_1';
try {
  await connectDB();
  mongoose.set('autoIndex', false);
  const Incident = (await import('../src/models/Incident.js')).default;
  const collection = Incident.collection;
  const db = Incident.db.db;
  if (!db) throw new Error('MongoDB database handle is unavailable');
  const exists = await db.listCollections({ name: collection.collectionName }).hasNext();
  if (!exists) await Incident.createCollection();
  await collection.updateMany({ region: { $exists: false } }, { $set: { region: 'global' } });
  const duplicates = await collection
    .aggregate<DuplicateIncidentGroup>([
      { $match: { status: 'OPEN' } },
      {
        $group: {
          _id: { monitorId: '$monitorId', region: '$region' },
          docs: { $push: { _id: '$_id', startedAt: '$startedAt' } },
          count: { $sum: 1 }
        }
      },
      { $match: { count: { $gt: 1 } } }
    ])
    .toArray();
  let resolved = 0;
  for (const group of duplicates) {
    const ordered = group.docs.sort(
      (a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
    );
    const ids = ordered.slice(1).map((item) => item._id);
    if (ids.length) {
      const result = await collection.updateMany(
        { _id: { $in: ids }, status: 'OPEN' },
        { $set: { status: 'RESOLVED', resolvedAt: new Date() } }
      );
      resolved += result.modifiedCount;
    }
  }
  const indexes = await collection.indexes();
  const old = indexes.find((item) => item.name === 'monitorId_1_status_1');
  if (old?.name) await collection.dropIndex(old.name);
  await collection.createIndex(
    { monitorId: 1, region: 1, status: 1 },
    { name: INDEX_NAME, unique: true, partialFilterExpression: { status: 'OPEN' } }
  );
  console.info(
    `Incident migration complete: assigned legacy incidents to global, resolved ${resolved} duplicate OPEN incident(s), and created the regional unique index.`
  );
} catch (error) {
  console.error('OPEN incident migration failed:', error);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
