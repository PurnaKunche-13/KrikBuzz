const SIZE = 640;
const LIMIT = 10 * 1024 * 1024;

// Large single-frame JPEGs can be resized before transfer. The API always performs
// authoritative validation and final WebP normalization even for preprocessed files.
export async function prepareRewardUpload(file: File): Promise<File> {
  if (file.size > LIMIT) throw new Error('Image must be 10 MB or smaller');
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) &&
    !/\.(?:jpe?g|png|webp)$/i.test(file.name)
  )
    throw new Error('Choose a JPG, PNG or WebP image');
  if (
    file.type !== 'image/jpeg' ||
    file.size < 512 * 1024 ||
    typeof createImageBitmap !== 'function'
  )
    return file;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    if (bitmap.width * bitmap.height > 25_000_000)
      throw new Error('Image is larger than 25 megapixels');
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    const scale = Math.min(SIZE / bitmap.width, SIZE / bitmap.height),
      w = Math.max(1, Math.round(bitmap.width * scale)),
      h = Math.max(1, Math.round(bitmap.height * scale));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, Math.floor((SIZE - w) / 2), Math.floor((SIZE - h) / 2), w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.9),
    );
    return blob?.type === 'image/webp' && blob.size < file.size
      ? new File([blob], 'product.webp', { type: 'image/webp' })
      : file;
  } catch (e) {
    if (e instanceof Error && e.message === 'Image is larger than 25 megapixels') throw e;
    return file; // Browser codec unavailable; the API can still process the original.
  } finally {
    bitmap?.close();
  }
}
