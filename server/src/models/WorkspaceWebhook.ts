import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const webhookSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, maxlength: 2048 },
    secretEncrypted: { type: String, required: true, select: false },
    events: {
      type: [String],
      enum: [
        'incident.opened',
        'incident.acknowledged',
        'incident.escalated',
        'incident.resolved',
        'ssl.expiring',
        'heartbeat.missed',
        'heartbeat.recovered'
      ],
      default: ['incident.opened', 'incident.resolved']
    },
    enabled: { type: Boolean, default: true },
    lastDeliveredAt: { type: Date, default: null },
    lastFailureAt: { type: Date, default: null }
  },
  { timestamps: true }
);
webhookSchema.index({ workspaceId: 1, createdAt: -1 });

export type WorkspaceWebhookDoc = InferSchemaType<typeof webhookSchema>;
const WorkspaceWebhook: Model<WorkspaceWebhookDoc> =
  (mongoose.models.WorkspaceWebhook as Model<WorkspaceWebhookDoc>) ||
  mongoose.model<WorkspaceWebhookDoc>('WorkspaceWebhook', webhookSchema);
export default WorkspaceWebhook;
