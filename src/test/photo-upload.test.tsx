import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { IMAGE_MIME_TYPES, MAX_MEDIA_BYTES, isSupportedImage } from "@/lib/image-upload";

// The Photo button must open the device gallery / system photo picker. A `capture`
// attribute on the image input makes Android launch the camera instead, so the
// composer markup is asserted directly.
// The jsdom environment has no file: import.meta.url, so resolve from the repo root.
const source = readFileSync(resolve(process.cwd(), "src/routes/index.tsx"), "utf8");

function photoInputTag(): string {
  const start = source.indexOf('id="photo-input"');
  expect(start).toBeGreaterThan(-1);
  return source.slice(start, source.indexOf("/>", start));
}

describe("Photo upload button", () => {
  it("uses a plain file input that opens the gallery picker", () => {
    const tag = photoInputTag();
    expect(tag).toContain('type="file"');
    expect(tag).toContain('accept="image/*"');
    expect(tag).not.toContain("capture");
  });

  it("opens the picker from the Photo button without launching the camera", () => {
    expect(source).toContain('htmlFor="photo-input"');
    expect(source).toContain('aria-label="Add photo from gallery"');
  });

  it("supports JPG, JPEG, PNG and WEBP images", () => {
    expect(IMAGE_MIME_TYPES).toEqual(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
    const accepted: [string, string][] = [
      ["photo.jpg", "image/jpeg"],
      ["photo.jpeg", "image/jpeg"],
      ["photo.png", "image/png"],
      ["photo.webp", "image/webp"],
      // Some Android pickers report an empty MIME type.
      ["scan.JPG", ""],
      ["shot.PNG", ""],
    ];
    for (const [name, type] of accepted) expect(isSupportedImage({ name, type })).toBe(true);
  });

  it("rejects unsupported files and keeps the 8 MB limit", () => {
    expect(isSupportedImage({ name: "doc.pdf", type: "application/pdf" })).toBe(false);
    expect(isSupportedImage({ name: "clip.mp4", type: "video/mp4" })).toBe(false);
    expect(isSupportedImage({ name: "anim.gif", type: "image/gif" })).toBe(false);
    expect(isSupportedImage({ name: "photo.jpg", type: "image/heic" })).toBe(false);
    expect(MAX_MEDIA_BYTES).toBe(8 * 1024 * 1024);
  });
});
