// CONCEPT: Embedding vs referencing
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// REFERENCED, in their own collection: a chat can grow without limit,
// one document can't be larger than 16 MB, and messages are loaded page by page.
const messageSchema = new mongoose.Schema({
  conversation: { type: ObjectId, ref: 'Conversation', required: true },
  sender: { type: ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, maxlength: 1000 },
  clientId: { type: String, required: true }, // made in the browser, so a retry can be recognized
}, { timestamps: { createdAt: true, updatedAt: false } });

messageSchema.index({ conversation: 1, _id: -1 });
messageSchema.index({ conversation: 1, sender: 1, clientId: 1 }, { unique: true });

export const Message = mongoose.model('Message', messageSchema);
