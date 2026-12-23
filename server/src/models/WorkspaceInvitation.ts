import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const invitationSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ['admin', 'member', 'viewer'], required: true, default: 'member' },
    tokenHash: { type: String, required: true, unique: true, select: false },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
invitationSchema.index({ workspaceId: 1, email: 1, acceptedAt: 1 });

export type WorkspaceInvitationDoc = InferSchemaType<typeof invitationSchema>;
const WorkspaceInvitation: Model<WorkspaceInvitationDoc> =
  (mongoose.models.WorkspaceInvitation as Model<WorkspaceInvitationDoc>) ||
  mongoose.model<WorkspaceInvitationDoc>('WorkspaceInvitation', invitationSchema);
export default WorkspaceInvitation;
