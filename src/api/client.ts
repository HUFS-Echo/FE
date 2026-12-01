import { clearSession, readAccessToken, saveAccessToken } from '../lib/session';
import type { ApiEnvelope } from './types';

/** `VITE_USE_MOCK=false`이면 실제 백엔드를 호출합니다. 그 외에는 기존 목 데이터로 동작합니다. */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
/**
 * 실서버 모드에서 서버에 닿지 못할 때(네트워크·시간 초과·5xx) 화면이 목 데이터로 대신 보여 주는 중인지.
 * 지금은 교수 "학습 범위 설정" 화면만 켜고 끕니다(그 화면을 떠나면 꺼요). 켜져 있으면 저장·게시가 실제 서버에 반영되지 않아요.
 */
let mockFallback = false;
export const isMockFallback = () => mockFallback;
export function setMockFallback(value: boolean) { mockFallback = value; }
/** 목 모드이거나 목 대체 표시 중이면 true */
export const isMockActive = () => USE_MOCK || mockFallback;
/** 서버에 닿지 못한 오류인지(응답 없음·시간 초과·5xx). 401/403/404/409 같은 정상 오류 응답은 false */
export function isServerUnavailable(error: unknown) {
  if (!(error instanceof ApiError)) return error instanceof TypeError;
  return (error.code === 0 && ['NETWORK_ERROR', 'TIMEOUT', 'API_BASE_URL_MISSING'].includes(error.errorCode)) || error.code >= 500;
}
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
export const MOCK_DELAY_ENABLED = false;
export const MOCK_FORCE_ERROR = false;
let mockDelayMs = MOCK_DELAY_ENABLED ? 300 : 0;
let mockForceError = MOCK_FORCE_ERROR;

export class ApiError extends Error {
  constructor(public readonly code: number, public readonly errorCode: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export function setMockOptions(options: { delay?: number | boolean; forceError?: boolean }) {
  if (options.delay !== undefined) mockDelayMs = typeof options.delay === 'number' ? Math.max(0, options.delay) : options.delay ? 300 : 0;
  if (options.forceError !== undefined) mockForceError = options.forceError;
}

/** Authorization 헤더를 만듭니다. */
export function getAuthHeaders(accessToken = readAccessToken()): Record<string, string> {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

function goToLogin() {
  if (typeof window === 'undefined') return;
  clearSession();
  window.history.replaceState({}, '', '/');
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function unwrap<T>(envelope: ApiEnvelope<T>): T {
  if (!envelope.success) {
    if (envelope.code === 401) goToLogin();
    throw new ApiError(envelope.code, envelope.error_code ?? 'UNKNOWN_ERROR', envelope.message);
  }
  return envelope.data as T;
}

/** 목 전송: 네트워크 요청 없이 factory 결과를 envelope로 감싸 반환합니다. */
export async function mockRequest<T>(operation: string, factory: () => T | Promise<T>, message = '요청이 완료됐어요.'): Promise<T> {
  if (mockDelayMs > 0) await new Promise((resolve) => window.setTimeout(resolve, mockDelayMs));
  if (mockForceError) return unwrap<T>({ success: false, code: 500, error_code: 'MOCK_FORCED_ERROR', message: '목 API 강제 오류입니다.', data: null as T });
  try {
    const data = await factory();
    return unwrap({ success: true, code: 200, message: `${operation}: ${message}`, data });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(500, 'MOCK_ERROR', error instanceof Error ? error.message : '목 API 오류가 발생했어요.');
  }
}

/** 목 모드면 mock, 아니면 실제 서버 호출을 실행합니다. */
export function request<T>(operation: string, mock: () => T | Promise<T>, live: () => Promise<T>, message?: string): Promise<T> {
  return USE_MOCK ? mockRequest<T>(operation, mock, message) : live();
}

export type FetchQuery = Record<string, string | number | boolean | null | undefined>;
export type FetchRequest = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  query?: FetchQuery;
  /** FormData·URLSearchParams는 그대로 보내고(Content-Type은 브라우저/고정값), 나머지는 JSON으로 보냅니다. */
  body?: unknown;
  accessToken?: string;
  /** 기본 타임아웃 없음. AI 출제처럼 오래 걸리는 요청만 지정합니다(ms). */
  timeoutMs?: number;
};

const AUTH_PATHS = ['/auth/login', '/auth/signup', '/auth/refresh'];
/** 'true'면 /auth/* 요청을 상대 경로로 보냅니다. 백엔드 refresh 쿠키가 SameSite=Lax라서, 주소가 다른 서버로 직접 보내면 브라우저가 쿠키를 저장하지 않아요. */
const AUTH_SAME_ORIGIN = import.meta.env.VITE_AUTH_SAME_ORIGIN === 'true';

function buildUrl(path: string, query?: FetchQuery) {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') params.set(key, String(value)); });
  const qs = params.toString();
  // /auth/*는 refresh 쿠키를 주고받는 요청이라, 설정이 켜져 있으면 프론트와 같은 주소로 보냅니다(개발 서버·Vercel이 백엔드로 중계).
  const base = AUTH_SAME_ORIGIN && path.startsWith('/auth/') ? '' : API_BASE_URL.replace(/\/$/, '');
  return `${base}${path}${qs ? `?${qs}` : ''}`;
}

type RefreshResult = { token: string | null; /** 서버가 재발급을 거절함(쿠키 없음·만료). 네트워크 오류는 false */ rejected: boolean };
let refreshing: Promise<RefreshResult> | null = null;
/** refresh token(HttpOnly 쿠키)으로 access token을 재발급합니다. 동시 호출은 한 번만 보냅니다. */
function refreshAccessToken(): Promise<RefreshResult> {
  if (!refreshing) {
    refreshing = (async (): Promise<RefreshResult> => {
      try {
        const response = await fetch(buildUrl('/auth/refresh'), { method: 'POST', credentials: 'include' });
        if (!response.ok) return { token: null, rejected: true };
        const envelope = await response.json() as ApiEnvelope<{ accessToken: string }>;
        const token = envelope.success ? envelope.data?.accessToken : undefined;
        if (!token) return { token: null, rejected: true };
        saveAccessToken(token);
        return { token, rejected: false };
      } catch { return { token: null, rejected: false }; }
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}
/** 본문을 fetch에 넘길 형태로 바꾸고, 필요한 Content-Type을 돌려줍니다. */
function encodeBody(body: unknown): { payload: BodyInit; contentType?: string } {
  if (typeof FormData !== 'undefined' && body instanceof FormData) return { payload: body };
  // form-urlencoded. 브라우저가 charset을 붙여 주므로 헤더는 직접 지정합니다.
  if (body instanceof URLSearchParams) return { payload: body.toString(), contentType: 'application/x-www-form-urlencoded' };
  return { payload: JSON.stringify(body), contentType: 'application/json' };
}
/** 오래 걸리는 요청용. AbortSignal.timeout이 없는 환경에서는 수동 타이머로 대신합니다. */
function timeoutSignal(timeoutMs: number): { signal: AbortSignal; clear: () => void } {
  if (typeof AbortSignal.timeout === 'function') return { signal: AbortSignal.timeout(timeoutMs), clear: () => {} };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}
async function send(request: FetchRequest, accessToken: string | undefined): Promise<Response> {
  const headers: Record<string, string> = { ...getAuthHeaders(accessToken) };
  const encoded = request.body === undefined ? null : encodeBody(request.body);
  if (encoded?.contentType) headers['Content-Type'] = encoded.contentType;
  const timeout = request.timeoutMs ? timeoutSignal(request.timeoutMs) : null;
  try {
    return await fetch(buildUrl(request.path, request.query), {
      method: request.method,
      headers,
      credentials: 'include',
      ...(timeout ? { signal: timeout.signal } : {}),
      ...(encoded ? { body: encoded.payload } : {}),
    });
  } catch (error) {
    if (timeout?.signal.aborted) throw new ApiError(0, 'TIMEOUT', '응답이 너무 오래 걸려서 중단했어요. 잠시 후 다시 시도해 주세요.');
    throw new ApiError(0, 'NETWORK_ERROR', error instanceof Error ? error.message : '서버에 연결할 수 없어요.');
  } finally {
    timeout?.clear();
  }
}

/**
 * 401이면 refresh 후 한 번 재시도하고, 재발급도 거절되면 로그인 화면으로 보냅니다.
 * 서버의 401 응답에는 CORS 헤더가 없어서, 브라우저는 401 대신 "네트워크 오류"로 보여 줘요. 그래서 오류가 나면 토큰 문제인지 재발급으로 한 번 확인합니다.
 */
async function sendWithRefresh(request: FetchRequest): Promise<Response> {
  if (!API_BASE_URL) throw new ApiError(0, 'API_BASE_URL_MISSING', 'VITE_API_BASE_URL을 설정해 주세요.');
  const isAuthPath = AUTH_PATHS.includes(request.path);
  const token = request.accessToken ?? readAccessToken();
  const expire = (): never => { goToLogin(); throw new ApiError(401, 'UNAUTHORIZED', '로그인이 만료됐어요. 다시 로그인해 주세요.'); };
  // 목 모드에서 저장된 가짜 토큰이 남아 있으면 서버가 항상 거절하므로 바로 다시 로그인하게 합니다.
  if (!isAuthPath && token?.startsWith('mock-')) return expire();
  let response: Response;
  try { response = await send(request, request.accessToken); }
  catch (error) {
    // 타임아웃은 토큰 문제가 아니라서 재발급·재시도를 하지 않습니다(오래 걸리는 요청을 두 번 보내지 않도록).
    if (isAuthPath || !token || (error instanceof ApiError && error.errorCode === 'TIMEOUT')) throw error;
    const refreshed = await refreshAccessToken();
    if (refreshed.token) return send(request, refreshed.token);
    if (refreshed.rejected) return expire();
    throw error;
  }
  if (response.status === 401 && !isAuthPath) {
    const refreshed = await refreshAccessToken();
    if (refreshed.token) response = await send(request, refreshed.token);
    if (response.status === 401) return expire();
  }
  return response;
}
async function readEnvelope<T>(response: Response): Promise<T> {
  let envelope: ApiEnvelope<T> | null = null;
  try { envelope = await response.json() as ApiEnvelope<T>; } catch { /* 빈 응답 또는 JSON이 아닌 응답 */ }
  if (!envelope || typeof envelope.success !== 'boolean') {
    // 웹서버가 본문 크기 제한으로 413을 직접 돌려주면 JSON이 아니에요.
    if (response.status === 413) throw new ApiError(413, 'FILE_TOO_LARGE', '파일은 20MB까지 올릴 수 있어요.');
    throw new ApiError(response.status, 'INVALID_RESPONSE', '서버 응답 형식이 올바르지 않아요.');
  }
  if (!envelope.success && response.status === 401) throw new ApiError(401, envelope.error_code ?? 'UNAUTHORIZED', envelope.message);
  return unwrap(envelope);
}

/** 실제 서버 호출. `{ success, code, message, data }` envelope에서 data만 반환합니다. */
export async function fetchRequest<T>(request: FetchRequest): Promise<T> {
  if (USE_MOCK) throw new ApiError(0, 'MOCK_TRANSPORT_ONLY', '현재는 목 모드예요. VITE_USE_MOCK=false로 설정해 주세요.');
  return readEnvelope<T>(await sendWithRefresh(request));
}

/** 파일을 그대로 내려주는 endpoint(PDF, 내보내기 등)용. 오류 응답은 envelope로 해석합니다. */
export async function fetchFile(request: FetchRequest): Promise<{ blob: Blob; fileName?: string }> {
  if (USE_MOCK) throw new ApiError(0, 'MOCK_TRANSPORT_ONLY', '현재는 목 모드예요. VITE_USE_MOCK=false로 설정해 주세요.');
  const response = await sendWithRefresh(request);
  if (!response.ok) return readEnvelope<never>(response);
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  let fileName: string | undefined;
  try { fileName = encoded ? decodeURIComponent(encoded) : plain; } catch { fileName = plain; }
  return { blob: await response.blob(), fileName };
}

export function fail(code: number, errorCode: string, message: string): never {
  throw new ApiError(code, errorCode, message);
}
