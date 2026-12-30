import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { composeAbortSignal, createBrowserApiClient, createScopedAbortSignal } from "./browser-client.js";
import { createRawJsonDecoder, createStandardEnvelopeDecoder } from "./envelope.js";
import { ClientApiError, extractErrorMessage, UpstreamApiError } from "./errors.js";
import { fetchSse, parseSseStream, type SseMessage } from "./sse.js";
import { createUpstreamClient } from "./upstream-client.js";

describe("browser-client & envelopes", () => {
  it("解析标准信封并在 401 时触发 onUnauthorized", async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 200, message: "ok", data: { id: "1" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 1001101, message: "Unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        }),
      );

    const client = createBrowserApiClient({
      decoder: createStandardEnvelopeDecoder({ successCode: 200 }),
      onUnauthorized,
      fetchImpl,
    });

    const data = await client.request("/api/me", { parse: (raw) => z.object({ id: z.string() }).parse(raw) });
    expect(data).toEqual({ id: "1" });

    await expect(client.request("/api/secret")).rejects.toBeInstanceOf(ClientApiError);
    expect(onUnauthorized).toHaveBeenCalledWith({ status: 401, path: "/api/secret" });
  });

  it("支持裸 REST JSON 解码器", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [1, 2] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Forbidden action" }), { status: 403 }));

    const client = createBrowserApiClient({
      decoder: createRawJsonDecoder(),
      fetchImpl,
    });

    expect(await client.request("/api/items")).toEqual({ items: [1, 2] });
    try {
      await client.request("/api/admin");
      expect.unreachable();
    } catch (err) {
      expect(extractErrorMessage(err)).toBe("Forbidden action");
    }
  });
});

describe("upstream-client", () => {
  it("执行前置守卫钩子并在契约漂移时调用回调并抛 502", async () => {
    const beforeRequest = vi.fn();
    const onContractDrift = vi.fn();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ code: 200, message: "ok", data: { count: "not-a-number" } }), {
        status: 200,
      }),
    );

    const upstream = createUpstreamClient({
      baseUrl: "https://api.example.com",
      beforeRequest,
      onContractDrift,
      fetchImpl,
    });

    await expect(
      upstream.requestJson("/items", {
        requestId: "req-1",
        token: "tok-1",
        parse: (raw) => z.object({ count: z.number() }).parse(raw),
      }),
    ).rejects.toBeInstanceOf(UpstreamApiError);

    expect(beforeRequest).toHaveBeenCalledWith("/items");
    expect(onContractDrift).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Bearer tok-1");
    expect(headers.get("x-request-id")).toBe("req-1");
  });
});

describe("sse", () => {
  it("跨 chunk 拆行解析 SSE 帧且 fetchSse 在 401 时触发登出钩子", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: meta\ndata: {"step":1}\n\nevent: del'));
        controller.enqueue(encoder.encode("ta\ndata: hello\ndata: world\n\n"));
        controller.close();
      },
    });
    const messages: SseMessage[] = [];
    await parseSseStream(stream, (m) => messages.push(m));
    expect(messages).toEqual([
      { event: "meta", data: '{"step":1}' },
      { event: "delta", data: "hello\nworld" },
    ]);

    const onUnauthorized = vi.fn();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ code: 1001101, message: "Expired" }), { status: 401 }));

    await expect(
      fetchSse("/api/stream", {
        onUnauthorized,
        onMessage: () => {},
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(ClientApiError);
    expect(onUnauthorized).toHaveBeenCalledWith({ status: 401, url: "/api/stream" });
  });
});

describe("createScopedAbortSignal fallback & cleanup", () => {
  const originalAny = Object.getOwnPropertyDescriptor(AbortSignal, "any");
  const originalTimeout = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");

  const restoreAbortSignalStatic = () => {
    if (originalAny) Object.defineProperty(AbortSignal, "any", originalAny);
    if (originalTimeout) Object.defineProperty(AbortSignal, "timeout", originalTimeout);
  };

  afterEach(() => {
    restoreAbortSignalStatic();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const makeAbortAwareFetch = (payload: unknown) =>
    vi.fn<typeof fetch>(async (_url, init) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        throw signal.reason;
      }
      return await new Promise<Response>((resolve, reject) => {
        const onAbort = () => reject(signal?.reason);
        signal?.addEventListener("abort", onAbort, { once: true });
        queueMicrotask(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve(new Response(JSON.stringify(payload), { status: 200 }));
        });
      });
    });

  it("原生 AbortSignal.any 缺失时降级成功（browser/upstream/sse 均兼容）", async () => {
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
    const controller = new AbortController();
    const browserFetch = makeAbortAwareFetch({ code: 200, message: "ok", data: { ok: true } });
    const client = createBrowserApiClient({ fetchImpl: browserFetch });
    expect(await client.request("/api/ping", { signal: controller.signal, timeoutMs: 500 })).toEqual({ ok: true });
    expect(browserFetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(composeAbortSignal(controller.signal, 500)).toBeInstanceOf(AbortSignal);

    const upstreamFetch = makeAbortAwareFetch({ code: 200, message: "ok", data: { status: "up" } });
    const upstream = createUpstreamClient({ baseUrl: "https://api.example.com", fetchImpl: upstreamFetch });
    expect(await upstream.requestJson("/health", { signal: controller.signal, timeoutMs: 500 })).toEqual({
      status: "up",
    });

    const sseFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          start(ctrl) {
            ctrl.enqueue(new TextEncoder().encode("data: ok\n\n"));
            ctrl.close();
          },
        }),
        { status: 200 },
      ),
    );
    const messages: SseMessage[] = [];
    await fetchSse("/api/events", {
      signal: controller.signal,
      timeoutMs: 500,
      onMessage: (m) => messages.push(m),
      fetchImpl: sseFetch,
    });
    expect(messages).toEqual([{ event: "message", data: "ok" }]);
  });

  it("原生 AbortSignal.timeout 缺失时降级成功", async () => {
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true });
    const fetchImpl = makeAbortAwareFetch({ code: 200, message: "ok", data: { value: 42 } });
    const client = createBrowserApiClient({ fetchImpl });
    expect(await client.request("/api/value", { timeoutMs: 1_000 })).toEqual({ value: 42 });
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("外部 signal 已取消或请求中途取消时透传 reason", () => {
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });

    const preAborted = new AbortController();
    const preReason = new DOMException("already cancelled", "AbortError");
    preAborted.abort(preReason);
    const preScoped = createScopedAbortSignal(preAborted.signal, 500);
    expect(preScoped.signal).toBe(preAborted.signal);
    expect(preScoped.signal?.reason).toBe(preReason);
    preScoped.cleanup();

    const midController = new AbortController();
    const midReason = new DOMException("manual abort", "AbortError");
    const midScoped = createScopedAbortSignal(midController.signal, 500);
    expect(midScoped.signal?.aborted).toBe(false);
    midController.abort(midReason);
    expect(midScoped.signal?.aborted).toBe(true);
    expect(midScoped.signal?.reason).toBe(midReason);
    midScoped.cleanup();
  });

  it("超时触发 TimeoutError（UpstreamApiError 504 与 ClientApiError NETWORK_ERROR）", async () => {
    vi.useFakeTimers();
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true });

    const neverResolveFetch = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        }),
    );

    const upstream = createUpstreamClient({ baseUrl: "https://api.example.com", fetchImpl: neverResolveFetch });
    const upstreamPromise = upstream.requestJson("/slow", { timeoutMs: 100 });
    const upstreamAssertion = expect(upstreamPromise).rejects.toMatchObject({
      status: 504,
      code: "UPSTREAM_TIMEOUT",
    });
    await vi.advanceTimersByTimeAsync(120);
    await upstreamAssertion;

    const browserClient = createBrowserApiClient({ fetchImpl: neverResolveFetch });
    const browserPromise = browserClient.request("/api/slow", { timeoutMs: 100 });
    const browserAssertion = expect(browserPromise).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
      cause: expect.objectContaining({ name: "TimeoutError" }),
    });
    await vi.advanceTimersByTimeAsync(120);
    await browserAssertion;
  });

  it("正常完成后定时器与外部 abort 监听器均已清理", async () => {
    vi.useFakeTimers();
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true });

    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    const controller = new AbortController();
    const removeListenerSpy = vi.spyOn(controller.signal, "removeEventListener");

    const client = createBrowserApiClient({
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(JSON.stringify({ code: 200, message: "ok", data: { done: true } }), { status: 200 }),
        ),
    });

    await expect(client.request("/api/fast", { signal: controller.signal, timeoutMs: 5_000 })).resolves.toEqual({
      done: true,
    });
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(removeListenerSpy).toHaveBeenCalledWith("abort", expect.any(Function));

    // 推进超过 timeoutMs 后不应再有残留超时回调触发
    await vi.advanceTimersByTimeAsync(10_000);
    expect(controller.signal.aborted).toBe(false);
  });
});
