// CONCEPT: Embedding vs referencing
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const conversationSchema = new mongoose.Schema({
  listing: { type: ObjectId, ref: 'Listing', required: true },
  buyer: { type: ObjectId, ref: 'User', required: true },
  seller: { type: ObjectId, ref: 'User', required: true },
  // EMBEDDED COPY: the conversation list would otherwise need one more query per conversation
  lastMessage: { type: new mongoose.Schema({ text: String, sender: ObjectId, at: Date }, { _id: false }) },
}, { timestamps: true });

conversationSchema.index({ listing: 1, buyer: 1 }, { unique: true }); // one chat per buyer and item
conversationSchema.index({ buyer: 1, updatedAt: -1 });
conversationSchema.index({ seller: 1, updatedAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
