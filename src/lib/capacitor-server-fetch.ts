import type { HttpOptions, HttpResponse } from "@capacitor/core";

type NativeRequest = (options: HttpOptions) => Promise<HttpResponse>;

type CapacitorServerFetchOptions = {
  serverOrigin: string;
  isNative: () => boolean | Promise<boolean>;
  nativeRequest: NativeRequest;
  browserFetch?: typeof fetch;
};

export function createCapacitorServerFnFetch({
  serverOrigin,
  isNative,
  nativeRequest,
  browserFetch,
}: CapacitorServerFetchOptions) {
  const allowedOrigin = new URL(serverOrigin).origin;

  return async (input: string | Request | URL, init?: RequestInit): Promise<Response> => {
    const request = typeof Request !== "undefined" && input instanceof Request ? input : undefined;
    if (!(await isNative())) return (browserFetch ?? fetch)(input, init);

    const requestInit = init ?? {};
    const requestBody = requestInit.body ?? (request?.body ? await request.clone().text() : undefined);
    if (requestBody != null && typeof requestBody !== "string") {
      throw new Error("This Android connection only accepts the app's serialized server requests.");
    }

    const inputUrl = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    const requestUrl = new URL(inputUrl, allowedOrigin);
    if (requestUrl.origin !== allowedOrigin) {
      throw new Error("The Android app can only contact its configured VARSHITH AI server.");
    }

    const headers = new Headers(request?.headers);
    new Headers(requestInit.headers).forEach((value, key) => headers.set(key, value));
    // CapacitorHttp is native (not browser CORS); identify the existing same-origin server.
    headers.set("Origin", allowedOrigin);
    const requestHeaders: Record<string, string> = {};
    headers.forEach((value, key) => { requestHeaders[key] = value; });

    const response = await nativeRequest({
      url: requestUrl.toString(),
      method: requestInit.method ?? request?.method ?? "GET",
      headers: requestHeaders,
      responseType: "text",
      ...(typeof requestBody === "string" ? { data: requestBody } : {}),
    });
    const responseBody = response.status === 204 || response.status === 205 || response.status === 304
      ? null
      : typeof response.data === "string"
        ? response.data
        : response.data === undefined
          ? ""
          : JSON.stringify(response.data) ?? "";

    return new Response(responseBody, { status: response.status, headers: response.headers });
  };
}