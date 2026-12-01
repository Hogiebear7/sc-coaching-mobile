import { API_BASE_URL } from "@/constants/config";
import { TENANT_LOCKED_CODE, markTenantLocked } from "./tenant-status";
import { clearToken, getToken } from "./token-store";

export class ApiError extends Error {
  status: number;
  /** The server's stable machine-readable code, when it sent one (the billing routes always do). */
  code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = "ApiError";
  }
}

// Set by AuthProvider so any 401 anywhere in the app (not just from an
// explicit auth screen) clears the stale token and drops the user back to
// login — the backend is the single source of truth on whether a token is
// still valid.
let onUnauthorized: (() => void) | null = null;
export function registerUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

// AI features need the member's explicit consent to send their data to the AI provider (gym-app lib/ai-consent.ts). The server refuses such a request with
// 403 + code "ai_consent_required" BEFORE anything reaches the provider. The root AiConsentHost registers a handler that asks the member; if they allow it the
// original request is sent again once, if they decline it fails with a plain message and nothing else in the app is affected.
export const AI_CONSENT_REQUIRED_CODE = "ai_consent_required";
export const AI_DECLINED_MESSAGE = "AI features are off. You can turn them on in Settings.";
let askAiConsent: (() => Promise<boolean>) | null = null;
export function registerAiConsentHandler(handler: (() => Promise<boolean>) | null) {
  askAiConsent = handler;
}

// If the prompt never appears or is never answered (seen on an iPhone: the screen sat on a spinner for good), the request gives up after this long instead of waiting for ever.
const CONSENT_WAIT_MS = 60_000;
export const CONSENT_UNANSWERED_MESSAGE = "We couldn't show the AI permission prompt. Close this screen, open it again and tap Allow when it asks.";
/** Asks the member for AI consent through the root prompt. Resolves true (allowed), false (declined) or null (the prompt was never answered in time). */
export async function requestAiConsent(): Promise<boolean | null> {
  if (!askAiConsent) return null;
  return Promise.race([askAiConsent(), new Promise<null>((resolve) => setTimeout(() => resolve(null), CONSENT_WAIT_MS))]);
}

// A request that gets no answer at all must fail with a plain message rather than leave a spinner for good. AI calls can legitimately take a while, so the limit is generous.
const REQUEST_TIMEOUT_MS = 90_000;
export const REQUEST_TIMEOUT_MESSAGE = "That took too long. Check your connection and try again.";
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (controller.signal.aborted) throw new ApiError(0, REQUEST_TIMEOUT_MESSAGE);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// A feature that is part of the App Subscription: the server answers 403 with "upgrade_required" (or "ai_upgrade_required" for AI) before doing any
// work. The root UpgradeHost registers a handler that explains it; the request still fails, with the server's own friendly message.
export const UPGRADE_CODES: ReadonlySet<string> = new Set(["upgrade_required", "ai_upgrade_required"]);
let onUpgradeRequired: ((message: string) => void) | null = null;
export function registerUpgradeHandler(handler: ((message: string) => void) | null) {
  onUpgradeRequired = handler;
}

function isConsentRefusal(status: number, json: unknown): boolean {
  return status === 403 && !!json && typeof json === "object" && "code" in json && json.code === AI_CONSENT_REQUIRED_CODE;
}

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; skipAuth?: boolean } = {},
  retriedAfterConsent = false
): Promise<T> {
  const { method = "GET", body, skipAuth = false } = options;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!skipAuth) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // Non-JSON response — fall through to the status-based error below.
  }

  if (!res.ok) {
    if (isConsentRefusal(res.status, json) && askAiConsent && !retriedAfterConsent) {
      const answer = await requestAiConsent();
      if (answer) return apiFetch<T>(path, options, true);
      throw new ApiError(403, answer === null ? CONSENT_UNANSWERED_MESSAGE : AI_DECLINED_MESSAGE);
    }
    if (res.status === 401 && !skipAuth) {
      await clearToken();
      onUnauthorized?.();
    }
    const message =
      json && typeof json === "object" && "message" in json && typeof json.message === "string"
        ? json.message
        : `Request failed (${res.status}).`;
    const code = json && typeof json === "object" && "code" in json && typeof json.code === "string" ? json.code : null;
    if (res.status === 403 && code && UPGRADE_CODES.has(code)) onUpgradeRequired?.(message);
    // The gym is paused for an unpaid platform subscription: show the unavailable screen (lib/tenant-status.ts).
    if (res.status === 423 && code === TENANT_LOCKED_CODE) markTenantLocked();
    throw new ApiError(res.status, message, code);
  }

  return json as T;
}

// For endpoints that stream plain text (the AI coach routes) rather than
// JSON. React Native's fetch doesn't reliably support reading a streamed
// response body chunk-by-chunk across platforms (Hermes' polyfill support
// is inconsistent), so this awaits the full text — no live token-by-token
// typing effect for now, but reliable everywhere. A streaming upgrade is a
// native-polish-phase item once this is running on real devices.
export async function apiFetchText(
  path: string,
  options: { body?: unknown } = {},
  retriedAfterConsent = false
): Promise<string> {
  const token = await getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  const text = await res.text();

  if (!res.ok) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON — keep the generic message.
    }
    if (isConsentRefusal(res.status, parsed) && askAiConsent && !retriedAfterConsent) {
      const answer = await requestAiConsent();
      if (answer) return apiFetchText(path, options, true);
      if (answer === null) throw new ApiError(403, CONSENT_UNANSWERED_MESSAGE);
      throw new ApiError(403, AI_DECLINED_MESSAGE);
    }
    if (res.status === 401) {
      await clearToken();
      onUnauthorized?.();
    }
    let message = `Request failed (${res.status}).`;
    if (parsed && typeof parsed === "object" && "message" in parsed && typeof parsed.message === "string") message = parsed.message;
    throw new ApiError(res.status, message);
  }

  return text;
}
