import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';

function slugFor(name: unknown): string {
  const base =
    String(name || 'workspace')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'workspace';
  return `${base}-${crypto.randomBytes(4).toString('hex')}`;
}

try {
  mongoose.set('autoIndex', false);
  await connectDB();
  const [User, Workspace, WorkspaceMember, Monitor, StatusPage] = await Promise.all([
    import('../src/models/User.js').then((module) => module.default),
    import('../src/models/Workspace.js').then((module) => module.default),
    import('../src/models/WorkspaceMember.js').then((module) => module.default),
    import('../src/models/Monitor.js').then((module) => module.default),
    import('../src/models/StatusPage.js').then((module) => module.default)
  ]);
  const users = await User.find({}).select('_id name defaultWorkspaceId').lean();
  let migrated = 0;
  for (const user of users) {
    let workspace = user.defaultWorkspaceId
      ? await Workspace.findById(user.defaultWorkspaceId)
      : null;
    if (!workspace) {
      workspace = await Workspace.create({
        name: `${user.name}'s workspace`,
        slug: slugFor(user.name),
        ownerId: user._id
      });
      await User.updateOne({ _id: user._id }, { $set: { defaultWorkspaceId: workspace._id } });
    }
    await WorkspaceMember.updateOne(
      { workspaceId: workspace._id, userId: user._id },
      { $setOnInsert: { role: 'owner', joinedAt: new Date() } },
      { upsert: true }
    );
    await Monitor.updateMany(
      { userId: user._id, $or: [{ workspaceId: null }, { workspaceId: { $exists: false } }] },
      { $set: { workspaceId: workspace._id, targetRegions: ['global'] } }
    );
    await StatusPage.updateMany(
      { userId: user._id, $or: [{ workspaceId: null }, { workspaceId: { $exists: false } }] },
      { $set: { workspaceId: workspace._id } }
    );
    migrated += 1;
  }
  console.info(`Workspace migration complete: ${migrated} user workspace(s) ensured.`);
} catch (error) {
  console.error('Workspace migration failed:', error);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
