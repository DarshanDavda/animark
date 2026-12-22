// Turns a photo the user picked into a small square avatar before it's uploaded: centre-cropped,
// 256px, WebP (JPEG where the browser can't encode WebP). Keeps uploads around 10-30 KB.
const SIZE = 256;
const MAX_INPUT_BYTES = 20 * 1024 * 1024;

export class PhotoError extends Error {}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

export async function avatarFromFile(file) {
  if (!file.type.startsWith("image/")) throw new PhotoError("That file isn't a photo. Choose a JPEG, PNG or WebP image.");
  if (file.size > MAX_INPUT_BYTES) throw new PhotoError("That photo is over 20 MB. Choose a smaller one.");

  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // honours the photo's EXIF rotation
  } catch {
    throw new PhotoError("Couldn't read that photo. Choose a JPEG, PNG or WebP image.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();

  let blob = await toBlob(canvas, "image/webp", 0.85);
  if (blob?.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", 0.85);
  if (!blob) throw new PhotoError("Couldn't prepare that photo. Try another one.");
  return blob;
}
