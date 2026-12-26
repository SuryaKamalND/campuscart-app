import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 60 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, select: false }, // missing for Google-only users; never loaded unless asked for
  googleId: { type: String },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  banned: { type: Boolean, default: false },
  tokenVersion: { type: Number, default: 0 }, // increasing it makes all older tokens invalid
}, { timestamps: true });

// Unique only where it exists: many users have no googleId
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

export const User = mongoose.model('User', userSchema);
