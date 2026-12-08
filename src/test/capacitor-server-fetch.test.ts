import { describe, expect, it, vi } from "vitest";
import type { HttpOptions, HttpResponse } from "@capacitor/core";
import { createCapacitorServerFnFetch } from "@/lib/capacitor-server-fetch";

const ORIGIN = "https://varshith-orbit-assistant.lovable.app";

function nativeResponse(data: unknown, status = 200): HttpResponse {
  return { data, status, headers: { "content-type": "application/json", "x-tss-serialized": "true" }, url: ORIGIN };
}

describe("Capacitor server-function transport", () => {
  it("routes serialized server calls through native HTTPS and preserves the response", async () => {
    const nativeRequest = vi.fn<(options: HttpOptions) => Promise<HttpResponse>>().mockResolvedValue(nativeResponse('{"ok":true}'));
    const webFetch = vi.fn<typeof fetch>();
    const fetchServerFn = createCapacitorServerFnFetch({
      serverOrigin: ORIGIN,
      isNative: () => true,
      nativeRequest,
      browserFetch: webFetch,
    });

    const result = await fetchServerFn("/_serverFn/abc123", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tsr-serverfn": "true" },
      body: '{"data":{"message":"Hello"}}',
    });

    expect(nativeRequest).toHaveBeenCalledTimes(1);
    expect(nativeRequest.mock.calls[0]?.[0]).toMatchObject({
      url: `${ORIGIN}/_serverFn/abc123`,
      method: "POST",
      data: '{"data":{"message":"Hello"}}',
      responseType: "text",
    });
    expect(nativeRequest.mock.calls[0]?.[0].headers?.["origin"]).toBe(ORIGIN);
    expect(await result.text()).toBe('{"ok":true}');
    expect(result.headers.get("x-tss-serialized")).toBe("true");
    expect(webFetch).not.toHaveBeenCalled();
  });

  it("keeps ordinary browser requests on the browser fetch path", async () => {
    const browserResponse = new Response("web response");
    const browserFetch = vi.fn<typeof fetch>().mockResolvedValue(browserResponse);
    const nativeRequest = vi.fn<(options: HttpOptions) => Promise<HttpResponse>>();
    const fetchServerFn = createCapacitorServerFnFetch({
      serverOrigin: ORIGIN,
      isNative: () => false,
      nativeRequest,
      browserFetch,
    });
    const result = await fetchServerFn("/_serverFn/abc123", { method: "GET" });

    expect(result).toBe(browserResponse);
    expect(browserFetch).toHaveBeenCalledTimes(1);
    expect(nativeRequest).not.toHaveBeenCalled();
  });

  it("rejects server-function targets outside the configured host", async () => {
    const nativeRequest = vi.fn<(options: HttpOptions) => Promise<HttpResponse>>();
    const fetchServerFn = createCapacitorServerFnFetch({
      serverOrigin: ORIGIN,
      isNative: () => true,
      nativeRequest,
    });

    await expect(fetchServerFn("https://example.com/_serverFn/abc123", { method: "POST" })).rejects.toThrow("configured VARSHITH AI server");
    expect(nativeRequest).not.toHaveBeenCalled();
  });

  it("supports empty no-content responses", async () => {
    const nativeRequest = vi.fn<(options: HttpOptions) => Promise<HttpResponse>>().mockResolvedValue(nativeResponse("", 204));
    const fetchServerFn = createCapacitorServerFnFetch({
      serverOrigin: ORIGIN,
      isNative: () => true,
      nativeRequest,
    });
    const result = await fetchServerFn("/_serverFn/abc123", { method: "POST" });

    expect(result.status).toBe(204);
    expect(await result.text()).toBe("");
  });
});