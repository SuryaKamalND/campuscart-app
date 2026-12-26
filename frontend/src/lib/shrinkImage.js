// Phone photos are often 3 to 8 MB. The browser makes them smaller before the upload,
// which also removes hidden data such as the GPS position.
export async function shrinkImage(file, maxSide = 1280) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`"${file.name}" is not a photo we can read`); });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare the photo'))), 'image/jpeg', 0.8);
  });
}
