import mongoose, { type Connection } from 'mongoose';
import { env } from './env.js';

export async function connectDB(uri: string = env.MONGODB_URI): Promise<Connection> {
  mongoose.set('strictQuery', true);
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  return mongoose.connection;
}

export async function disconnectDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
