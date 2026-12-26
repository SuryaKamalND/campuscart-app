// CONCEPT: File upload handling
import multer from 'multer';

// The file stays in memory (at most 1 MB) until its real type is checked. Nothing touches the disk.
export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1, fields: 0 },
}).single('image');
