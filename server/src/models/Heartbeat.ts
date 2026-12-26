// A job that must check in on schedule.
import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const recentPingSchema = new mongoose.Schema(
  {
    at: { type: Date, required: true },
    ok: { type: Boolean, required: true }
  },
  { _id: false }
);

const schema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    tokenHash: { type: String, required: true, unique: true, select: false },
    periodMinutes: { type: Number, required: true, min: 1 },
    graceMinutes: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['UP', 'DOWN', 'PENDING'], default: 'PENDING' },
    lastPingAt: { type: Date, default: null },
    dueAt: { type: Date, default: null },
    recentPings: { type: [recentPingSchema], default: [] }
  },
  { timestamps: true }
);
schema.index({ status: 1, dueAt: 1 });

export type HeartbeatDoc = InferSchemaType<typeof schema>;
const Heartbeat: Model<HeartbeatDoc> =
  (mongoose.models.Heartbeat as Model<HeartbeatDoc>) ||
  mongoose.model<HeartbeatDoc>('Heartbeat', schema);
export default Heartbeat;
