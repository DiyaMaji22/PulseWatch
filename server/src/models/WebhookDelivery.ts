import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const webhookDeliverySchema = new mongoose.Schema({
  workspaceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workspace',
    required: true,
    index: true
  },
  webhookId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'WorkspaceWebhook',
    required: true,
    index: true
  },
  event: { type: String, required: true },
  statusCode: { type: Number, default: null },
  durationMs: { type: Number, required: true, min: 0 },
  success: { type: Boolean, required: true },
  errorCode: { type: String, default: null },
  signaturePrefix: { type: String, default: null },
  isTest: { type: Boolean, default: false },
  deliveredAt: { type: Date, default: Date.now }
});

webhookDeliverySchema.index({ deliveredAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });
webhookDeliverySchema.index({ webhookId: 1, deliveredAt: -1 });

export type WebhookDeliveryDoc = InferSchemaType<typeof webhookDeliverySchema>;
const WebhookDelivery: Model<WebhookDeliveryDoc> =
  (mongoose.models.WebhookDelivery as Model<WebhookDeliveryDoc>) ||
  mongoose.model<WebhookDeliveryDoc>('WebhookDelivery', webhookDeliverySchema);
export default WebhookDelivery;
