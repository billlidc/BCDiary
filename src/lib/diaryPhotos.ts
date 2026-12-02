import { supabase } from "./supabaseClient";

export const diaryPhotos = supabase.storage.from("diary-photos");
export const maxPhotosPerMemory = 12;
const maxPhotoSize = 15 * 1024 * 1024;
const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

function isHeic(file: File) {
  return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

export function photoFileError(file: File): string | null {
  if (!Object.hasOwn(extensions, file.type) && !isHeic(file)) {
    return `${file.name}: choose a JPEG, PNG, WebP, AVIF, or HEIC photo.`;
  }
  if (!file.size || file.size > maxPhotoSize) return `${file.name}: choose a photo up to 15 MB.`;
  return null;
}

async function preparePhoto(file: File): Promise<Blob> {
  if (!isHeic(file)) return file;

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error();
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", .9));
    if (!jpeg) throw new Error();
    return jpeg;
  } catch {
    throw new Error(`${file.name}: this browser can’t open HEIC. Use Safari or choose a JPEG copy.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function removeUnusedPhotos(paths: string[]) {
  if (!paths.length) return;
  // Storage only allows deleting objects that no saved entry references.
  await diaryPhotos.remove(paths).catch(() => undefined);
}

export async function uploadDiaryPhotos(files: File[], authorId: string) {
  const paths: string[] = [];
  try {
    for (const file of files) {
      const validationError = photoFileError(file);
      if (validationError) throw new Error(validationError);
      const photo = await preparePhoto(file);
      const path = `${authorId}/${crypto.randomUUID()}.${extensions[photo.type]}`;
      paths.push(path);
      const { error } = await diaryPhotos.upload(path, photo, { contentType: photo.type });
      if (error) throw new Error(`${file.name}: ${error.message}`);
    }
    return paths;
  } catch (error) {
    await removeUnusedPhotos(paths);
    throw error;
  }
}
