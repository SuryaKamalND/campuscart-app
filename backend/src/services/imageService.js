// CONCEPT: File upload handling (type check and storage)
import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { detectImageType } from '../utils/detectImageType.js';

// GridFS stores files in MongoDB. Files on the server's own disk would disappear with every deploy.
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'photos' });

export async function saveImage(ownerId, file) {
  if (!file) throw new AppError(400, 'Choose a photo');
  const contentType = detectImageType(file.buffer); // from the bytes, not from what the browser claims
  if (!contentType) throw new AppError(415, 'Only JPEG, PNG and WebP photos are allowed');

  // Our own name: the original file name is never used
  const upload = bucket().openUploadStream('photo', { metadata: { owner: ownerId, contentType } });
  await new Promise((resolve, reject) => {
    upload.on('finish', resolve).on('error', reject).end(file.buffer);
  });
  return { id: upload.id.toString() };
}

export async function openImage(id) {
  const _id = new mongoose.Types.ObjectId(id);
  const [file] = await bucket().find({ _id }).toArray();
  if (!file) throw new AppError(404, 'Photo not found');
  return { contentType: file.metadata.contentType, length: file.length, stream: bucket().openDownloadStream(_id) };
}

// A listing may only use photos that its seller uploaded
export async function assertOwnImages(ownerId, ids) {
  const unique = [...new Set(ids)].map((id) => new mongoose.Types.ObjectId(id));
  const files = await bucket().find({ _id: { $in: unique }, 'metadata.owner': new mongoose.Types.ObjectId(ownerId) }).toArray();
  if (files.length !== ids.length) throw new AppError(400, 'Please check your input', { imageIds: ['A photo was not found'] });
}
