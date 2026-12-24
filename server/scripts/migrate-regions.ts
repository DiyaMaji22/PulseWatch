import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';

try {
  // Disable Mongoose's automatic index creation until legacy documents have
  // their region values populated. The incident migration creates its unique
  // partial index only after duplicate OPEN incidents have been reconciled.
  mongoose.set('autoIndex', false);
  await connectDB();
  const [Monitor, CheckLog, Incident] = await Promise.all([
    import('../src/models/Monitor.js').then((module) => module.default),
    import('../src/models/CheckLog.js').then((module) => module.default),
    import('../src/models/Incident.js').then((module) => module.default)
  ]);
  await Monitor.updateMany(
    { $or: [{ targetRegions: { $exists: false } }, { targetRegions: { $size: 0 } }] },
    { $set: { targetRegions: ['global'], regionalStatuses: [] } }
  );
  await CheckLog.updateMany({ region: { $exists: false } }, { $set: { region: 'global' } });
  await Incident.updateMany({ region: { $exists: false } }, { $set: { region: 'global' } });
  await CheckLog.collection.createIndex(
    { monitorId: 1, region: 1, checkedAt: -1 },
    { name: 'monitorId_1_region_1_checkedAt_-1' }
  );
  console.info(
    'Regional migration complete. Legacy monitors, logs and incidents are assigned to global.'
  );
} catch (error) {
  console.error('Regional monitoring migration failed:', error);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
