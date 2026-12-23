import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, lowercase: true, trim: true, unique: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    settings: {
      sloTargetPercentage: { type: Number, min: 90, max: 100, default: 99.9 },
      escalationMinutes: { type: Number, min: 5, max: 1440, default: 30 }
    }
  },
  { timestamps: true }
);

export type WorkspaceDoc = InferSchemaType<typeof workspaceSchema>;
const Workspace: Model<WorkspaceDoc> =
  (mongoose.models.Workspace as Model<WorkspaceDoc>) ||
  mongoose.model<WorkspaceDoc>('Workspace', workspaceSchema);
export default Workspace;
