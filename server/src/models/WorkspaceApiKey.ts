import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const workspaceApiKeySchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    keyPrefix: { type: String, required: true },
    keyHash: { type: String, required: true, unique: true, select: false },
    scopes: {
      type: [String],
      enum: ['monitors:read', 'monitors:write', 'incidents:write', 'heartbeats:write'],
      required: true,
      validate: {
        validator: (scopes: string[]) => scopes.length > 0,
        message: 'At least one scope is required'
      }
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    lastUsedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
workspaceApiKeySchema.index({ workspaceId: 1, createdAt: -1 });

export type WorkspaceApiKeyDoc = InferSchemaType<typeof workspaceApiKeySchema>;
const WorkspaceApiKey: Model<WorkspaceApiKeyDoc> =
  (mongoose.models.WorkspaceApiKey as Model<WorkspaceApiKeyDoc>) ||
  mongoose.model<WorkspaceApiKeyDoc>('WorkspaceApiKey', workspaceApiKeySchema);
export default WorkspaceApiKey;
