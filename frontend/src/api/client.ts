const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "/api").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  token?: string;
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, body, headers, ...requestOptions } = options;
  const requestHeaders = new Headers(headers);
  if (body !== undefined) requestHeaders.set("Content-Type", "application/json");
  if (token) requestHeaders.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) return undefined as T;
  const responseBody: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token) {
      window.dispatchEvent(new Event("quickconnect:session-expired"));
    }
    let detail = `Request failed with status ${response.status}`;
    if (typeof responseBody === "object" && responseBody !== null && "detail" in responseBody) {
      const serverDetail = responseBody.detail;
      if (typeof serverDetail === "string") {
        detail = serverDetail;
      } else if (typeof serverDetail === "object" && serverDetail !== null && "message" in serverDetail) {
        detail = String(serverDetail.message);
        if ("claimed_by_organization" in serverDetail) {
          detail += ` (${String(serverDetail.claimed_by_organization)}).`;
        }
      }
    }
    throw new ApiError(detail, response.status);
  }
  return responseBody as T;
}

export const apiClient = {
  get: <T>(path: string, token?: string) => apiRequest<T>(path, { method: "GET", token }),
  post: <T>(path: string, body?: unknown, token?: string) =>
    apiRequest<T>(path, { method: "POST", body, token }),
  put: <T>(path: string, body?: unknown, token?: string) =>
    apiRequest<T>(path, { method: "PUT", body, token }),
  patch: <T>(path: string, body?: unknown, token?: string) =>
    apiRequest<T>(path, { method: "PATCH", body, token }),
  delete: <T>(path: string, token?: string) => apiRequest<T>(path, { method: "DELETE", token }),
};
