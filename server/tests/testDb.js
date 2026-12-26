import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';
import CheckLog from '../src/models/CheckLog.js';
import Heartbeat from '../src/models/Heartbeat.js';
import Incident from '../src/models/Incident.js';
import StatusPage from '../src/models/StatusPage.js';
import Workspace from '../src/models/Workspace.js';
import WorkspaceMember from '../src/models/WorkspaceMember.js';
import WorkspaceInvitation from '../src/models/WorkspaceInvitation.js';
import WorkspaceWebhook from '../src/models/WorkspaceWebhook.js';
import WorkspaceApiKey from '../src/models/WorkspaceApiKey.js';
import WebhookDelivery from '../src/models/WebhookDelivery.js';

let mongo;
export async function connectTestDB() {
  if (process.env.MONGODB_TEST_URI) await connectDB(process.env.MONGODB_TEST_URI);
  else {
    mongo = await MongoMemoryServer.create();
    await connectDB(mongo.getUri());
  }
  await Promise.all([
    User.init(),
    Monitor.init(),
    CheckLog.init(),
    Heartbeat.init(),
    Incident.init(),
    StatusPage.init(),
    Workspace.init(),
    WorkspaceMember.init(),
    WorkspaceInvitation.init(),
    WorkspaceWebhook.init(),
    WorkspaceApiKey.init(),
    WebhookDelivery.init()
  ]);
}
export async function clearTestDB() {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({}))
  );
}
export async function closeTestDB() {
  await disconnectDB();
  if (mongo) {
    await mongo.stop();
    mongo = null;
  }
}
