import playwright from "/opt/appjet/browser/node_modules/playwright/index.js";

const { chromium } = playwright;

const URL = process.argv[2];
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

try {
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.getByText("VARSHITH AI").first().waitFor({ timeout: 20000 });
  check("lobby renders on deployed app", true);

  await page.getByRole("button", { name: /^Text$/ }).first().click();
  await page.waitForTimeout(400);

  const input = page.locator("#photo-input");
  await input.waitFor({ state: "attached", timeout: 8000 });

  const attrs = await input.evaluate((el) => ({
    type: el.getAttribute("type"),
    accept: el.getAttribute("accept"),
    capture: el.getAttribute("capture"),
    multiple: el.hasAttribute("multiple"),
  }));
  check("input type=file", attrs.type === "file", JSON.stringify(attrs));
  check("accept=image/*", attrs.accept === "image/*", attrs.accept ?? "null");
  check("no capture attribute (gallery, not camera)", attrs.capture === null, attrs.capture ?? "null");
  check("single selection", attrs.multiple === false);

  const chooserPromise = page.waitForEvent("filechooser", { timeout: 8000 });
  await page.locator('label[for="photo-input"]').click();
  const chooser = await chooserPromise;
  check("tapping Photo opens the system file/photo picker", true, "filechooser event fired");

  await chooser.setFiles({ name: "gallery-photo.png", mimeType: "image/png", buffer: PNG });
  const preview = page.locator('img[alt="Selected photo preview"]');
  await preview.waitFor({ state: "visible", timeout: 8000 });
  const previewSrc = await preview.getAttribute("src");
  check("selected image shows as preview", previewSrc?.startsWith("data:image/") === true);

  await page.getByRole("button", { name: /SEND/i }).first().click();
  const bubble = page.locator('img[alt="Attached photo"]');
  await bubble.waitFor({ state: "visible", timeout: 15000 });
  check("image is sent into the chat as an attachment", true);
  check("preview cleared after send", (await preview.count()) === 0);

  // cancel path: reopening and dismissing must not break the composer
  await page.locator('label[for="photo-input"]').click().catch(() => {});
  await page.waitForTimeout(300);
  check("composer still usable after reopening picker", (await page.locator("#photo-input").count()) === 1);

  check("no page errors", errors.length === 0, errors.join(" | "));
} catch (err) {
  check("verification run completed", false, String(err).split("\n")[0]);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
