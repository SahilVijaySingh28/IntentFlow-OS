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
  lastLoginAt: { type: Date, default: undefined },
  seedKey: { type: String, trim: true, maxlength: 120, index: true },
}, { timestamps: true, collection: 'users' })

userSchema.set('toJSON', {
  transform: (_document, returnedObject) => {
    delete returnedObject.passwordHash
    delete returnedObject.__v
    return returnedObject
  },
})

userSchema.set('toObject', {
  transform: (_document, returnedObject) => {
    delete returnedObject.passwordHash
    delete returnedObject.__v
    return returnedObject
  },
})

export default mongoose.models.User || mongoose.model('User', userSchema)
