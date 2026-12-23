import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const memberSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: {
      type: String,
      enum: ['owner', 'admin', 'member', 'viewer'],
      required: true,
      default: 'member'
    },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    joinedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);
memberSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });

export type WorkspaceMemberDoc = InferSchemaType<typeof memberSchema>;
const WorkspaceMember: Model<WorkspaceMemberDoc> =
  (mongoose.models.WorkspaceMember as Model<WorkspaceMemberDoc>) ||
  mongoose.model<WorkspaceMemberDoc>('WorkspaceMember', memberSchema);
export default WorkspaceMember;
