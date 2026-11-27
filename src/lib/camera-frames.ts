export type RealtimeVideoFrame = {
  data: string;
  mimeType: "image/jpeg";
};

export function captureRealtimeVideoFrame(
  video: HTMLVideoElement,
  maxDimension = 512,
  quality = 0.65,
): RealtimeVideoFrame | null {
  if (video.videoWidth <= 0 || video.videoHeight <= 0) return null;

  const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) return null;

  try {
    context.drawImage(video, 0, 0, width, height);
    const encoded = canvas.toDataURL("image/jpeg", quality);
    const separator = encoded.indexOf(",");
    if (separator < 0) return null;
    const data = encoded.slice(separator + 1);
    return data ? { data, mimeType: "image/jpeg" } : null;
  } catch {
    return null;
  }
}