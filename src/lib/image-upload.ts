/**
 * Helpers for the gallery photo picker.
 *
 * The Photo button must open the device gallery / system photo picker on Android
 * Chrome and Android WebView, so the input never uses the `capture` attribute and
 * no camera is launched automatically.
 */
export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;

/** JPG, JPEG, PNG and WEBP — the formats the Vision AI step accepts. */
export const IMAGE_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
export const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

/**
 * Some Android pickers hand back an empty MIME type, so fall back to the
 * file extension before rejecting a selection as unsupported.
 */
export function isSupportedImage(file: { type: string; name: string }): boolean {
  const type = (file.type || "").toLowerCase();
  if (type) return IMAGE_MIME_TYPES.includes(type);
  return IMAGE_EXTENSIONS.test(file.name || "");
}

/** Reads a picked file as a data URL for the preview and the Vision AI request. */
export function readFileAsDataURL(file: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}
