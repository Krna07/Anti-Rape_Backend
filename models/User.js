const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const verificationSchema = new mongoose.Schema({
  idType:          { type: String, enum: ['aadhaar','pan','voter_id','passport','driving_license'] },
  idNumberHash:    { type: String },
  idNameAsEntered: { type: String },
  dob:             { type: Date },
  selfieUrl:       { type: String },
  idInHandUrl:     { type: String },
  submittedAt:     { type: Date },
  consentAt:       { type: Date },
  status:          { type: String, enum: ['none','pending','approved','rejected','locked','banned'], default: 'none' },
  rejectionReason: { type: String },
  rejectionCount:  { type: Number, default: 0 },
  reviewedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt:      { type: Date },
}, { _id: false });

const userSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },
  email:    { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  phone:    { type: String, sparse: true },
  role:     { type: String, enum: ['user', 'rescuer', 'admin', 'police', 'ambulance'], default: 'user' },
  urgentContact: { type: String, default: '' },
  location: {
    type:        { type: String, default: 'Point' },
    coordinates: { type: [Number], default: [0, 0] }
  },
  socketId:        { type: String, default: '' },
  isOnline:        { type: Boolean, default: false },
  lastActive:      { type: Date, default: Date.now },
  heroPoints:      { type: Number, default: 0 },
  savedCount:      { type: Number, default: 0 },
  alertsTriggered: { type: Number, default: 0 },
  alertsResponded: { type: Number, default: 0 },
  trustScore:      { type: Number, default: 100 },
  isSuspended:      { type: Boolean, default: false },
  verificationLevel: { type: Number, default: 0 },
  verification:      { type: verificationSchema, default: () => ({}) },
}, { timestamps: true });

userSchema.index({ location: '2dsphere' });
userSchema.index({ 'verification.idNumberHash': 1 }, { unique: true, sparse: true });
userSchema.index({ phone: 1 }, { unique: true, sparse: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = async function (entered) {
  return bcrypt.compare(entered, this.password);
};

module.exports = mongoose.model('User', userSchema);
