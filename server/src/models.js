import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const owner = { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true };

export const User = model('User', new Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  plan: { type: String, enum: ['free', 'pro'], default: 'free' },
  projectCount: { type: Number, default: 0 },
  usageMonth: { type: String, default: '' },
  usageCount: { type: Number, default: 0 },
  waitlistedAt: Date,
  businessName: String,
  udyamNumber: String,
  udyamDate: Date,
  gstin: String,
}, { timestamps: true }));

export const Project = model('Project', new Schema({
  owner,
  name: { type: String, required: true },
  client: { type: String, required: true },
  scope: [String],
  exclusions: [String],
  lines: [new Schema({ _id: false, id: String, type: { type: String }, text: String }, { _id: false, id: false })],
  revisionLimit: Number,
  price: { type: Number, required: true },
  hourlyRate: { type: Number, required: true },
  creditDays: { type: Number, default: 0 },
  clientInIndia: { type: Boolean, default: true },
  agreement: {
    status: { type: String, enum: ['none', 'sent', 'confirmed'], default: 'none' },
    confirmedBy: String,
    confirmedAt: Date,
  },
  delivery: {
    status: { type: String, enum: ['delivered', 'accepted', 'objected'] },
    deliveredAt: Date,
    note: String,
    objection: String,
    decidedAt: Date,
  },
  payments: [{ amount: Number, date: Date, note: String }],
  clientToken: { type: String, unique: true, sparse: true },
}, { timestamps: true }));

export const Check = model('Check', new Schema({
  owner,
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  message: String,
  verdict: { type: String, enum: ['in_scope', 'out_of_scope', 'unclear', 'not_a_request'] },
  // One check per ask. `message` is the untouched original; asks from it share a batch.
  batch: String,
  askId: Number,
  quote: String,
  gist: String,
  kind: String,
  script: String,
  markers: [String],
  cited: [new Schema({ _id: false, id: String, type: { type: String }, text: String }, { _id: false, id: false })],
  retrieval: { type: String, enum: ['all', 'keyword'] },
  clarifyingQuestion: String,
  // Hash of everything the verdict depended on, for reuse.
  cacheKey: String,
  rules: [String],
  // Set when the freelancer counts this request as one of the included revisions.
  revisionUsedAt: Date,
  notListed: Boolean,
  nearest: [new Schema({ _id: false, id: String, type: { type: String }, text: String }, { _id: false, id: false })],
  // Checks saved before line IDs existed.
  citedLine: String,
  citedType: String,
  reason: String,
  hours: Number,
  // How the hours were reached (A4).
  estimate: { o: Number, m: Number, p: Number, e: Number, sigma: Number, wide: Boolean, n: Number, analog: Number, bias: Number, hours: Number },
  reply: String,
  changeTitle: String,
  changeDescription: String,
}, { timestamps: true }));

export const ChangeOrder = model('ChangeOrder', new Schema({
  owner,
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  check: { type: Schema.Types.ObjectId, ref: 'Check', required: true, unique: true },
  title: String,
  description: String,
  hours: Number,
  rate: Number,
  // Total in rupees, GST included. The paise fields are exact.
  amount: Number,
  subtotalPaise: Number,
  gstPaise: Number,
  totalPaise: Number,
  // The system's estimate, and what the job really took.
  estimatedHours: Number,
  actualHours: Number,
  status: { type: String, enum: ['draft', 'sent', 'accepted', 'declined'], default: 'draft' },
  tokenHash: { type: String, unique: true, sparse: true },
  tokenExpires: Date,
  tokenUsed: Boolean,
  decidedAt: Date,
  // Kept when the client accepts: the exact text shown, its hash, times, IP and browser.
  acceptance: { text: String, textHash: String, atUtc: String, atIst: String, ip: String, userAgent: String },
}, { timestamps: true }));

const eventSchema = new Schema({
  owner,
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  seq: Number,
  type: String,
  at: Date,
  payload: String,
  prevHash: String,
  hash: String,
});
eventSchema.index({ project: 1, seq: 1 }, { unique: true });
export const Event = model('Event', eventSchema);

// Login sessions. Only a hash of the cookie value is stored; MongoDB removes expired ones.
export const Session = model('Session', new Schema({
  tokenHash: { type: String, required: true, unique: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}));
