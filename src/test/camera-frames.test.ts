import { afterEach, describe, expect, it, vi } from "vitest";
import { captureRealtimeVideoFrame } from "@/lib/camera-frames";

afterEach(() => vi.restoreAllMocks());

describe("realtime camera frames", () => {
  it("does not encode a camera before its first frame is ready", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 0 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 0 });
    expect(captureRealtimeVideoFrame(video)).toBeNull();
  });

  it("resizes the frame and encodes a JPEG for the live session", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 1920 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 1080 });
    const drawImage = vi.fn();
    const context = { drawImage } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,ZmFrZQ==");

    expect(captureRealtimeVideoFrame(video)).toEqual({ data: "ZmFrZQ==", mimeType: "image/jpeg" });
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 512, 288);
    expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.65);
  });

  it("stops safely when canvas encoding is unavailable", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 480 });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(captureRealtimeVideoFrame(video)).toBeNull();
  });
});