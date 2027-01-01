import mongoose from 'mongoose'
import { ROLES, DEFAULT_ROLE } from '../constants/roles.js'

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: {
    type: String,
    required: true,
    unique: true,
    index: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
  },
  passwordHash: { type: String, required: true, select: false, maxlength: 255 },
  role: { type: String, enum: ROLES, default: DEFAULT_ROLE },
  isActive: { type: Boolean, default: true },
  authVersion: { type: Number, default: 0 },
  passwordChangedAt: Date,
  resetHash: { type: String, select: false, unique: true, sparse: true },
  resetExpiresAt: { type: Date, select: false },
  resetRequestedAt: { type: Date, select: false },
  sessions: {
    type: [new mongoose.Schema({
      sessionId: { type: String, required: true },
      device: { type: String, required: true, maxlength: 64 },
      signedInAt: { type: Date, required: true },
      expiresAt: { type: Date, required: true },
    }, { _id: false })],
    select: false,
    default: undefined,
  },
  pendingInvite: { type: Boolean, default: false },
  inviteHash: { type: String, select: false, unique: true, sparse: true },
  inviteExpiresAt: Date,
  lastLoginAt: { type: Date, default: undefined },
  savedRequests: {
    type: [{ objective: { type: String, required: true, trim: true, maxlength: 1000 } }],
    select: false,
    default: undefined,
  },
  seedKey: { type: String, trim: true, maxlength: 120, index: true },
}, { timestamps: true, collection: 'users' })

userSchema.set('toJSON', {
  transform: (_document, returnedObject) => {
    delete returnedObject.passwordHash
    delete returnedObject.inviteHash
    delete returnedObject.authVersion
    delete returnedObject.sessions
    delete returnedObject.resetHash
    delete returnedObject.resetExpiresAt
    delete returnedObject.resetRequestedAt
    delete returnedObject.savedRequests
    delete returnedObject.__v
    return returnedObject
  },
})

userSchema.set('toObject', {
  transform: (_document, returnedObject) => {
    delete returnedObject.passwordHash
    delete returnedObject.inviteHash
    delete returnedObject.authVersion
    delete returnedObject.sessions
    delete returnedObject.resetHash
    delete returnedObject.resetExpiresAt
    delete returnedObject.resetRequestedAt
    delete returnedObject.savedRequests
    delete returnedObject.__v
    return returnedObject
  },
})

export default mongoose.models.User || mongoose.model('User', userSchema)
