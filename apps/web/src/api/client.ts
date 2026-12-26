// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The one way the web app talks to the local server.
 * Scope: JSON and binary requests with the required `X-LTTS-Client` header (the server's CSRF
 *   guard), uniform `ApiError`s carrying the server's stable error codes, and audio blob fetches.
 *   Every request also tells connection.ts whether the server answered and whether this device
 *   needs pairing (LAN mode).
 * Does NOT belong: Caching or React state (queries.ts) — keep this framework-free and testable.
 */
import { readWordTimes, type WordTime } from '@/lib/wordTiming';
import { reportError } from '@/lib/errorReports';
import { reportPairing, reportServerReachable } from './connection';

export const CLIENT_HEADER = { 'X-LTTS-Client': 'web' } as const;

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code;
    this.details = body.details ?? {};
  }
}

const NETWORK_ERROR: ApiErrorBody = {
  code: 'network_error',
  message: "Can't reach the local server. Make sure TTSNative is still running on the computer.",
};

async function toError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { error?: ApiErrorBody };
    if (body.error) return new ApiError(response.status, body.error);
  } catch {
    // fall through to a generic error
  }
  return new ApiError(response.status, {
    code: 'http_error',
    message: `The server answered ${response.status}.`,
  });
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  json?: unknown;
  body?: BodyInit;
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function buildUrl(path: string, query?: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { ...CLIENT_HEADER };
  let body = options.body;
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  }
  // Bound the wait for headers even if the worker or the local connection stalls.
  // Leave room for cold model loading, then synthesis. Never repeat a write here.
  const deadline = new AbortController();
  const timer = setTimeout(
    () => deadline.abort(new DOMException('Request timed out', 'TimeoutError')),
    options.timeoutMs ?? 15 * 60_000,
  );
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body: body ?? null,
      signal: options.signal ? AbortSignal.any([options.signal, deadline.signal]) : deadline.signal,
      credentials: 'same-origin',
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (deadline.signal.aborted) {
      const timeout = new ApiError(408, {
        code: 'request_timeout',
        message: 'The server took too long to respond. Check the result before trying again.',
      });
      reportError(timeout, 'http', 'request_timeout');
      throw timeout;
    }
    reportServerReachable(false);
    const failure = new ApiError(0, NETWORK_ERROR);
    reportError(failure, 'http', 'network_error');
    throw failure;
  } finally {
    clearTimeout(timer);
  }
  reportServerReachable(true);
  if (response.ok) {
    reportPairing(false);
    return response;
  }
  const error = await toError(response);
  reportPairing(error.status === 401 && error.code === 'device_not_paired');
  reportError(error, 'http', `http_${error.status}`, response.headers.get('X-Error-ID'));
  throw error;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (!options.signal?.aborted) reportError(error, 'http', 'invalid_response');
    throw error;
  }
}

export function apiResponse(path: string, options: RequestOptions = {}): Promise<Response> {
  return send(path, options);
}

/** A binary response, such as generated audio, as a Blob. */
export async function apiBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
  return (await send(path, options)).blob();
}

export interface PreparedAudio {
  /** Direct same-origin URL for an audio element (WebKit refuses media from Blob URLs). */
  url: string;
  duration: number;
  wordTimes?: readonly WordTime[];
}

/**
 * Make sure audio exists (failures arrive as JSON errors), then return the direct URL the server
 * advertises for the cached clip. The response body is discarded; the media element streams it.
 */
export async function prepareAudio(
  path: string,
  options: RequestOptions = {},
): Promise<PreparedAudio> {
  const response = await send(path, options);
  const duration = Number(response.headers.get('X-Audio-Duration') ?? '0');
  const url = response.headers.get('X-Audio-Url') ?? buildUrl(path, options.query);
  await response.body?.cancel().catch(() => undefined);
  const wordTimes = readWordTimes(response.headers.get('X-Word-Timings'));
  return {
    url,
    duration: Number.isFinite(duration) ? duration : 0,
    ...(wordTimes ? { wordTimes } : {}),
  };
}

export function describeError(error: unknown): string {
  reportError(error, 'runtime');
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}
