import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const statusPageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    monitorIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Monitor' }],
    isPublic: { type: Boolean, default: true }
  },
  { timestamps: true }
);
statusPageSchema.index({ userId: 1, createdAt: -1 });

export type StatusPageDoc = InferSchemaType<typeof statusPageSchema>;
const StatusPage: Model<StatusPageDoc> =
  (mongoose.models.StatusPage as Model<StatusPageDoc>) ||
  mongoose.model<StatusPageDoc>('StatusPage', statusPageSchema);
export default StatusPage;
