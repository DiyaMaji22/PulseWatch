import mongoose, { type InferSchemaType, type Model } from 'mongoose';

const incidentSchema = new mongoose.Schema(
  {
    monitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Monitor',
      required: true,
      index: true
    },
    region: { type: String, default: 'global' },
    startedAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date, default: null },
    status: { type: String, enum: ['OPEN', 'RESOLVED'], default: 'OPEN' },
    cause: { type: String, required: true, maxlength: 500 },
    acknowledgedAt: { type: Date, default: null },
    acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    escalationCount: { type: Number, min: 0, default: 0 },
    lastEscalatedAt: { type: Date, default: null },
    notes: [
      {
        text: { type: String, required: true, maxlength: 1000 },
        authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        authorName: { type: String, required: true, maxlength: 80 },
        createdAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

incidentSchema.index(
  { monitorId: 1, region: 1, status: 1 },
  {
    name: 'monitorId_1_region_1_status_1',
    unique: true,
    partialFilterExpression: { status: 'OPEN' }
  }
);

export type IncidentDoc = InferSchemaType<typeof incidentSchema>;
const Incident: Model<IncidentDoc> =
  (mongoose.models.Incident as Model<IncidentDoc>) ||
  mongoose.model<IncidentDoc>('Incident', incidentSchema);
export default Incident;
