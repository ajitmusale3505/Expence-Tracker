import type { ApiErrorEnvelope } from '@tracker/shared';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fields?: Record<string, string>;
  public readonly isNetworkError: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
    isNetworkError = false
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.isNetworkError = isNetworkError;
  }
}

let csrfTokenMemory: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfTokenMemory = token;
}

export function getCsrfToken(): string | null {
  return csrfTokenMemory;
}

export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorizedHandler = fn;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect, headers, method = 'GET', ...rest } = options;
  const upperMethod = method.toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(upperMethod);

  const mergedHeaders = new Headers(headers);
  if (!(rest.body instanceof FormData) && !mergedHeaders.has('Content-Type') && rest.body !== undefined) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (isMutating && csrfTokenMemory) {
    mergedHeaders.set('X-CSRF-Token', csrfTokenMemory);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...rest,
      method: upperMethod,
      headers: mergedHeaders,
      credentials: 'include',
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      "Couldn't connect to your saved data. Your form is still here; retry when connected.",
      undefined,
      true
    );
  }

  if (response.status === 401 && !skipAuthRedirect && onUnauthorizedHandler) {
    onUnauthorizedHandler();
  }

  if (!response.ok) {
    let payload: ApiErrorEnvelope | null = null;
    try {
      payload = (await response.json()) as ApiErrorEnvelope;
    } catch {
      payload = null;
    }
    const isConnectivityFailure =
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504 ||
      (response.status >= 500 && payload === null);
    throw new ApiClientError(
      response.status,
      payload?.error?.code ?? (isConnectivityFailure ? 'SERVICE_UNAVAILABLE' : 'HTTP_ERROR'),
      payload?.error?.message ??
        (isConnectivityFailure
          ? "Couldn't connect to your saved data. Your form is still here; retry when connected."
          : `Request failed with status ${response.status}.`),
      payload?.error?.fields,
      isConnectivityFailure
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}
