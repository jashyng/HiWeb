import { buildUrlWithQuery, type QueryParamValue } from "@jashyng/hiweb-core/url";

import { createStandardEnvelopeDecoder, type EnvelopeDecoder } from "./envelope.js";
import { ClientApiError } from "./errors.js";

export interface BrowserClientFallbackMessages {
  readonly network: string;
  readonly invalidResponse: string;
}

export interface BrowserApiClientOptions {
  readonly baseUrl?: string;
  readonly decoder?: EnvelopeDecoder;
  readonly defaultTimeoutMs?: number;
  readonly credentials?: RequestCredentials;
  readonly getHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  readonly getFallbackMessages?: () => BrowserClientFallbackMessages;
  readonly onUnauthorized?: (context: { readonly status: number; readonly path: string }) => void;
  readonly fetchImpl?: typeof fetch;
}

export interface BrowserRequestOptions<T> {
  readonly method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly query?: Readonly<Record<string, QueryParamValue>>;
  readonly json?: unknown;
  readonly form?: FormData;
  readonly headers?: Record<string, string>;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly parse?: (data: unknown) => T;
  readonly skipUnauthorizedHandler?: boolean;
}

export interface BrowserApiClient {
  request<T = unknown>(path: string, options?: BrowserRequestOptions<T>): Promise<T>;
}

const DEFAULT_MESSAGES: BrowserClientFallbackMessages = {
  network: "Network request failed. Please check your connection and try again.",
  invalidResponse: "Unexpected server response. Please try again later.",
};

export interface ScopedAbortSignal {
  readonly signal: AbortSignal | undefined;
  readonly cleanup: () => void;
}

const NOOP_CLEANUP = () => {};

/** 组合外部取消信号与超时信号；缺失原生 AbortSignal.any / AbortSignal.timeout 时降级为标准 AbortController + setTimeout。 */
export function createScopedAbortSignal(external?: AbortSignal, timeoutMs?: number): ScopedAbortSignal {
  if (timeoutMs === undefined) {
    return { signal: external, cleanup: NOOP_CLEANUP };
  }

  if (external?.aborted) {
    return { signal: external, cleanup: NOOP_CLEANUP };
  }

  if (typeof AbortSignal.any === "function" && typeof AbortSignal.timeout === "function") {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    return {
      signal: external ? AbortSignal.any([external, timeoutSignal]) : timeoutSignal,
      cleanup: NOOP_CLEANUP,
    };
  }

  const controller = new AbortController();
  let cleaned = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onExternalAbort = () => {
    cleanup();
    controller.abort(external?.reason);
  };

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    external?.removeEventListener("abort", onExternalAbort);
  };

  external?.addEventListener("abort", onExternalAbort, { once: true });
  timer = setTimeout(() => {
    cleanup();
    controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
  }, timeoutMs);

  return { signal: controller.signal, cleanup };
}

export function composeAbortSignal(external?: AbortSignal, timeoutMs?: number): AbortSignal | undefined {
  return createScopedAbortSignal(external, timeoutMs).signal;
}

export function createBrowserApiClient(options: BrowserApiClientOptions = {}): BrowserApiClient {
  const baseUrl = options.baseUrl ?? "";
  const decoder = options.decoder ?? createStandardEnvelopeDecoder();
  const fetchImpl = options.fetchImpl ?? fetch;
  const credentials = options.credentials ?? "same-origin";

  return {
    async request<T = unknown>(path: string, req: BrowserRequestOptions<T> = {}): Promise<T> {
      const messages = options.getFallbackMessages?.() ?? DEFAULT_MESSAGES;
      const targetUrl = buildUrlWithQuery(`${baseUrl}${path}`, req.query ?? {});
      const headers = new Headers(await options.getHeaders?.());
      for (const [k, v] of Object.entries(req.headers ?? {})) {
        headers.set(k, v);
      }

      let body: BodyInit | undefined;
      if (req.form) {
        body = req.form;
      } else if (req.json !== undefined) {
        if (!headers.has("content-type")) headers.set("content-type", "application/json");
        body = JSON.stringify(req.json);
      }

      const { signal, cleanup } = createScopedAbortSignal(req.signal, req.timeoutMs ?? options.defaultTimeoutMs);
      let response: Response;
      let rawBody: unknown;
      try {
        try {
          response = await fetchImpl(targetUrl, {
            method: req.method ?? (body !== undefined ? "POST" : "GET"),
            headers,
            body,
            credentials,
            signal,
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError" && req.signal?.aborted) {
            throw error;
          }
          throw new ClientApiError(0, "NETWORK_ERROR", messages.network, { cause: error });
        }

        rawBody = await response.json().catch(() => null);
      } finally {
        cleanup();
      }

      const decoded = decoder.decode(response.status, response.ok, rawBody, messages.invalidResponse);
      if (!decoded.ok) {
        if ((response.status === 401 || decoded.status === 401) && !req.skipUnauthorizedHandler) {
          options.onUnauthorized?.({ status: 401, path });
        }
        throw new ClientApiError(decoded.status, decoded.code, decoded.message, { details: decoded.details });
      }

      if (req.parse) {
        try {
          return req.parse(decoded.data);
        } catch (error) {
          throw new ClientApiError(response.status, "INVALID_RESPONSE_SCHEMA", messages.invalidResponse, {
            cause: error,
          });
        }
      }
      return decoded.data as T;
    },
  };
}
