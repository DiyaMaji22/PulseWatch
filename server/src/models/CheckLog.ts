import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const checkLogSchema = new mongoose.Schema(
  {
    monitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
    region: { type: String, default: 'global', index: true },
    statusCode: { type: Number, default: null },
    responseTimeMs: { type: Number, required: true, min: 0 },
    isUp: { type: Boolean, required: true },
    errorMessage: { type: String, default: null },
    sslStatus: {
      type: String,
      enum: ['VALID', 'INVALID', 'NOT_APPLICABLE', 'UNKNOWN'],
      default: 'NOT_APPLICABLE'
    },
    sslExpiresAt: { type: Date, default: null },
    sslDaysRemaining: { type: Number, default: null },
    inMaintenance: { type: Boolean, default: false },
    checkedAt: { type: Date, default: Date.now }
  },
  { timestamps: false }
);

checkLogSchema.index({ monitorId: 1, region: 1, checkedAt: -1 });
// 35 days of raw check history allows a complete rolling 30-day analytics window.
checkLogSchema.index({ checkedAt: 1 }, { expireAfterSeconds: 35 * 24 * 60 * 60 });

export type CheckLogDoc = InferSchemaType<typeof checkLogSchema>;
const CheckLog: Model<CheckLogDoc> =
  (mongoose.models.CheckLog as Model<CheckLogDoc>) ||
  mongoose.model<CheckLogDoc>('CheckLog', checkLogSchema);
export default CheckLog;
