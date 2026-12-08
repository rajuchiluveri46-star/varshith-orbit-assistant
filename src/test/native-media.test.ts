import { describe, expect, it } from "vitest";
import { encodeMediaChunk, getMediaStoreDestination } from "@/lib/native-media";

describe("native Gallery media preparation", () => {
  it.each([
    ["image/jpeg", "Pictures/VARSHITH AI", "jpg"],
    ["image/png", "Pictures/VARSHITH AI", "png"],
    ["image/webp", "Pictures/VARSHITH AI", "webp"],
    ["video/mp4", "Movies/VARSHITH AI", "mp4"],
  ])("routes %s to the correct MediaStore folder", (mimeType, relativePath, extension) => {
    expect(getMediaStoreDestination(mimeType)).toMatchObject({ relativePath, extension });
  });

  it("rejects formats outside the supported Android Gallery types", () => {
    expect(() => getMediaStoreDestination("video/webm")).toThrow("Only JPG, PNG, WEBP, and MP4");
  });

  it("encodes binary chunks without changing their bytes", () => {
    expect(encodeMediaChunk(new Uint8Array([0, 1, 2, 255]))).toBe("AAEC/w==");
  });
});