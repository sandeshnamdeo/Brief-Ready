const mongoose = require('mongoose');

const VersionSnapshotSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    timestamp: { type: Date, default: Date.now },
    source: {
      type: String,
      enum: ['initial', 'manual_edit', 'client_reconcile'],
      default: 'initial'
    },
    clientReply: { type: String, default: '' },
    diff: { type: mongoose.Schema.Types.Mixed, default: null },
    data: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { _id: false }
);

const AnalysisSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    workspaceId: {
      type: String,
      required: true,
      default: 'default',
      trim: true,
      maxlength: 80,
      index: true
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    cat: { type: String, required: true, default: 'Other' },
    msg: { type: String, required: true, maxlength: 12000 },
    version: { type: Number, default: 1, min: 1 },
    consentAccepted: { type: Boolean, default: true },
    shareToken: { type: String },
    shareCreatedAt: { type: Date },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    versionHistory: { type: [VersionSnapshotSchema], default: [] }
  },
  {
    timestamps: true,
    minimize: false
  }
);

AnalysisSchema.index({ workspaceId: 1, createdAt: -1 });
AnalysisSchema.index(
  { shareToken: 1 },
  {
    unique: true,
    partialFilterExpression: { shareToken: { $type: 'string' } }
  }
);

module.exports = mongoose.model('Analysis', AnalysisSchema);