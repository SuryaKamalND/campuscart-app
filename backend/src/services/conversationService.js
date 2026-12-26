import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { Listing } from '../models/Listing.js';
import { Message } from '../models/Message.js';
import { AppError } from '../utils/AppError.js';

const { trusted } = mongoose;

export const presentMessage = (m) => ({
  id: String(m._id), conversationId: String(m.conversation), sender: String(m.sender), text: m.text,
  clientId: m.clientId, createdAt: m.createdAt,
});

// Someone who isn't part of a chat gets "not found", so ids don't reveal which chats exist.
export async function findOwnConversation(userId, id) {
  const conversation = userId && await Conversation.findOne({ _id: id, $or: [{ buyer: userId }, { seller: userId }] });
  if (!conversation) throw new AppError(404, 'Conversation not found');
  return conversation;
}

export async function openConversation(userId, listingId) {
  const listing = await Listing.findById(listingId);
  if (!listing || listing.status === 'removed') throw new AppError(404, 'Listing not found');
  if (listing.seller.equals(userId)) throw new AppError(403, "You can't chat with yourself");
  const key = { listing: listing._id, buyer: userId };
  const existing = await Conversation.findOne(key);
  if (existing) return { id: existing.id, created: false };
  try {
    return { id: (await Conversation.create({ ...key, seller: listing.seller })).id, created: true };
  } catch (err) {
    if (err.code !== 11000) throw err; // two clicks at once: the unique index kept one
    return { id: (await Conversation.findOne(key)).id, created: false };
  }
}

export async function listConversations(userId) {
  const rows = await Conversation.find({ $or: [{ buyer: userId }, { seller: userId }] })
    .sort({ updatedAt: -1 }).limit(50)
    .populate('listing', 'title').populate('buyer', 'name').populate('seller', 'name').lean();
  return rows.map((c) => {
    const other = String(c.buyer._id) === String(userId) ? c.seller : c.buyer;
    return {
      id: String(c._id), listing: { id: String(c.listing._id), title: c.listing.title },
      otherName: other.name, lastMessage: c.lastMessage ?? null,
    };
  });
}

// Newest 50; `before` for older ones, `after` for messages missed while offline. Always oldest first.
export async function listMessages(userId, id, { before, after }) {
  await findOwnConversation(userId, id);
  const filter = { conversation: id };
  if (after) filter._id = trusted({ $gt: after });
  else if (before) filter._id = trusted({ $lt: before });
  const rows = await Message.find(filter).sort({ _id: after ? 1 : -1 }).limit(50).lean();
  return (after ? rows : rows.reverse()).map(presentMessage);
}

// Saves first; the caller sends it to the others only afterwards.
export async function sendMessage(userId, { conversationId, text, clientId }) {
  const conversation = await findOwnConversation(userId, conversationId); // checked for EVERY message
  let message;
  try {
    message = await Message.create({ conversation: conversationId, sender: userId, text, clientId });
  } catch (err) {
    if (err.code !== 11000) throw err;
    // The browser sent it again because it never got our answer
    message = await Message.findOne({ conversation: conversationId, sender: userId, clientId });
    return { message: presentMessage(message), conversation, isNew: false };
  }
  conversation.lastMessage = { text: text.slice(0, 100), sender: userId, at: message.createdAt };
  await conversation.save();
  return { message: presentMessage(message), conversation, isNew: true };
}
