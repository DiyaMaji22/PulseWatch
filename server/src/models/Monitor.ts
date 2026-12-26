import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const responseValidationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['none', 'contains', 'json'], default: 'none' },
    text: { type: String, maxlength: 500, default: '' },
    path: { type: String, maxlength: 200, default: '' },
    operator: { type: String, enum: ['exists', 'equals', 'contains'], default: 'exists' },
    value: { type: String, maxlength: 500, default: '' }
  },
  { _id: false }
);

const notificationsSchema = new mongoose.Schema(
  {
    emailEnabled: { type: Boolean, default: false },
    discordWebhookEncrypted: { type: String, default: null, select: false },
    telegramBotTokenEncrypted: { type: String, default: null, select: false },
    telegramChatId: { type: String, default: null, select: false }
  },
  { _id: false }
);

const maintenanceWindowSchema = new mongoose.Schema(
  {
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    label: { type: String, maxlength: 80, default: '' },
    recurringWeekly: { type: Boolean, default: false }
  },
  { _id: false }
);

const sslSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['VALID', 'INVALID', 'NOT_APPLICABLE', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    expiresAt: { type: Date, default: null },
    daysRemaining: { type: Number, default: null },
    issuer: { type: String, default: null },
    error: { type: String, default: null },
    checkedAt: { type: Date, default: null },
    lastExpiryAlertAt: { type: Date, default: null }
  },
  { _id: false }
);

const monitorSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true
    },
    targetRegions: {
      type: [String],
      default: ['global'],
      validate: {
        validator: (items: string[]) =>
          items.length > 0 &&
          items.length <= 10 &&
          new Set(items).size === items.length &&
          items.every((item) => /^[a-z0-9][a-z0-9-]{1,31}$/.test(item)),
        message: 'Select 1–10 valid, unique monitoring regions'
      }
    },
    regionalStatuses: [
      {
        _id: false,
        region: { type: String, required: true },
        status: { type: String, enum: ['UP', 'DOWN', 'PENDING'], default: 'PENDING' },
        consecutiveFailures: { type: Number, min: 0, default: 0 },
        lastCheckedAt: { type: Date, default: null },
        responseTimeMs: { type: Number, default: null }
      }
    ],
    name: { type: String, required: true, trim: true, maxlength: 100 },
    url: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator(value: string) {
          try {
            const parsed = new URL(value);
            return (
              ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
            );
          } catch {
            return false;
          }
        },
        message: 'URL must use http:// or https:// and cannot contain credentials'
      }
    },
    checkType: { type: String, enum: ['http', 'tcp', 'dns'], default: 'http' },
    method: { type: String, enum: ['GET', 'HEAD', 'POST'], default: 'GET' },
    requestBodyEncrypted: { type: String, default: null, select: false },
    tcpPort: { type: Number, min: 1, max: 65535, default: null },
    dnsRecordType: {
      type: String,
      enum: ['A', 'AAAA', 'CNAME', 'TXT', 'MX', null],
      default: null
    },
    dnsExpectedValue: { type: String, maxlength: 255, default: '' },
    failureThreshold: { type: Number, min: 1, max: 10, default: 2 },
    tags: {
      type: [String],
      default: [],
      validate: {
        validator: (items: string[]) =>
          items.length <= 10 &&
          new Set(items).size === items.length &&
          items.every((item) => /^[a-z0-9][a-z0-9-]{0,23}$/.test(item)),
        message: 'Up to 10 unique tags matching /^[a-z0-9][a-z0-9-]{0,23}$/ are allowed'
      }
    },
    intervalMinutes: { type: Number, enum: [1, 5, 15], default: 5 },
    expectedStatus: { type: Number, min: 100, max: 599, default: 200 },
    timeoutMs: { type: Number, min: 1000, max: 30000, default: 5000 },
    requestHeadersEncrypted: { type: String, default: null, select: false },
    responseValidation: { type: responseValidationSchema, default: () => ({}) },
    notifications: { type: notificationsSchema, default: () => ({}) },
    ssl: { type: sslSchema, default: () => ({}) },
    maintenanceUntil: { type: Date, default: null },
    maintenanceWindows: { type: [maintenanceWindowSchema], default: [] },
    isPaused: { type: Boolean, default: false },
    status: { type: String, enum: ['UP', 'DOWN', 'PENDING'], default: 'PENDING' },
    consecutiveFailures: { type: Number, min: 0, default: 0 },
    lastCheckedAt: { type: Date, default: null }
  },
  { timestamps: true, minimize: false }
);

monitorSchema.index({ userId: 1, createdAt: -1 });
monitorSchema.index({ workspaceId: 1, createdAt: -1 });
monitorSchema.index({ workspaceId: 1, tags: 1 });
monitorSchema.index({ isPaused: 1, lastCheckedAt: 1 });

export type MonitorDoc = InferSchemaType<typeof monitorSchema>;
const Monitor: Model<MonitorDoc> =
  (mongoose.models.Monitor as Model<MonitorDoc>) ||
  mongoose.model<MonitorDoc>('Monitor', monitorSchema);
export default Monitor;
