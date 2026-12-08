import { Capacitor, registerPlugin } from "@capacitor/core";

type MediaKind = "image" | "video";

type MediaDestination = {
  kind: MediaKind;
  mimeType: string;
  relativePath: "Pictures/VARSHITH AI" | "Movies/VARSHITH AI";
  extension: string;
};

type SaveStarted = { transferId: string; chunkSize: number };
export type SavedMedia = { uri: string; relativePath: string };

type MediaStorePlugin = {
  startSave(options: { filename: string; mimeType: string }): Promise<SaveStarted>;
  writeChunk(options: { transferId: string; data: string }): Promise<void>;
  finishSave(options: { transferId: string }): Promise<SavedMedia>;
  cancelSave(options: { transferId: string }): Promise<void>;
};

const mediaStore = registerPlugin<MediaStorePlugin>("MediaStoreSaver");

export function getMediaStoreDestination(mimeType: string): MediaDestination {
  const normalized = mimeType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (normalized === "image/jpeg") return { kind: "image", mimeType: normalized, relativePath: "Pictures/VARSHITH AI", extension: "jpg" };
  if (normalized === "image/png") return { kind: "image", mimeType: normalized, relativePath: "Pictures/VARSHITH AI", extension: "png" };
  if (normalized === "image/webp") return { kind: "image", mimeType: normalized, relativePath: "Pictures/VARSHITH AI", extension: "webp" };
  if (normalized === "video/mp4") return { kind: "video", mimeType: normalized, relativePath: "Movies/VARSHITH AI", extension: "mp4" };
  throw new Error("Only JPG, PNG, WEBP, and MP4 media can be saved to Gallery.");
}

export function encodeMediaChunk(bytes: Uint8Array): string {
  let binary = "";
  const sliceLength = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += sliceLength) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + sliceLength)));
  }
  return btoa(binary);
}

function withExtension(filename: string, extension: string): string {
  const name = filename.trim() || `varshith-ai-output.${extension}`;
  const safeName = name.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f]/g, "_") ?? `varshith-ai-output.${extension}`;
  return /\.[a-z0-9]{2,5}$/i.test(safeName) ? safeName : `${safeName}.${extension}`;
}

export async function saveMediaToGallery(
  blob: Blob,
  filename: string,
  onProgress?: (percent: number) => void,
): Promise<SavedMedia> {
  if (!Capacitor.isNativePlatform()) throw new Error("Gallery saving is available in the Android app.");
  if (blob.size === 0) throw new Error("This media file is empty.");

  const destination = getMediaStoreDestination(blob.type);
  const started = await mediaStore.startSave({
    filename: withExtension(filename, destination.extension),
    mimeType: destination.mimeType,
  });
  if (!started.transferId || !Number.isInteger(started.chunkSize) || started.chunkSize < 1 || started.chunkSize > 1_048_576) {
    throw new Error("Android did not prepare a safe Gallery save.");
  }

  onProgress?.(0);
  try {
    for (let offset = 0; offset < blob.size; offset += started.chunkSize) {
      const chunk = blob.slice(offset, Math.min(blob.size, offset + started.chunkSize));
      const data = encodeMediaChunk(new Uint8Array(await chunk.arrayBuffer()));
      await mediaStore.writeChunk({ transferId: started.transferId, data });
      onProgress?.(Math.round(((offset + chunk.size) / blob.size) * 100));
    }
    return await mediaStore.finishSave({ transferId: started.transferId });
  } catch (error) {
    try { await mediaStore.cancelSave({ transferId: started.transferId }); } catch { /* preserve original failure */ }
    throw error;
  }
}