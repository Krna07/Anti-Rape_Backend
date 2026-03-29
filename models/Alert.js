const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema({
  victim:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  victimName: { type: String },
  location: {
    type:        { type: String, default: 'Point' },
    coordinates: { type: [Number], default: [0, 0] }
  },
  status: { type: String, enum: ['active', 'resolved', 'false_alarm', 'expired'], default: 'active' },
  responders: [{
    user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name:        { type: String },
    respondedAt: { type: Date, default: Date.now }
  }],
  falseReports: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  helpRequests: [{
    user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name:        { type: String },
    trustScore:  { type: Number },
    status:      { type: String, enum: ['pending','approved','rejected','expired'], default: 'pending' },
    requestedAt: { type: Date, default: Date.now }
  }],
  evidence: {
    screenshotUrl: { type: String, default: null },
    audioUrl:      { type: String, default: null },
    locationLogs:  [{ lat: Number, lng: Number, timestamp: { type: Date, default: Date.now } }]
  },
  // Feedback left by responders — visible on victim's next SOS
  feedback: [{
    reporter:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reporterName:{ type: String },
    comment:     { type: String, maxlength: 200 },
    createdAt:   { type: Date, default: Date.now }
  }],
  autoExpired:  { type: Boolean, default: false },
  resolvedAt:   { type: Date },
}, { timestamps: true });

alertSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Alert', alertSchema);
