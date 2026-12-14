import { API_PREFIX, type ErrorCode } from '@english-bot/api-contract/client';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'network' | 'unknown',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

/** Строка запроса без пустых значений. */
export function toQuery(query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

/**
 * HTTP-клиент админки. Токен админа живёт час; он хранится в sessionStorage вкладки, чтобы
 * перезагрузка страницы не требовала повторного входа, и удаляется при выходе и на 401.
 */
export class AdminApi {
  private token: string | null;
  private readonly unauthorizedListeners = new Set<() => void>();

  constructor(
    private readonly baseUrl = API_PREFIX,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly storage: Pick<
      Storage,
      'getItem' | 'setItem' | 'removeItem'
    > | null = typeof sessionStorage === 'undefined' ? null : sessionStorage,
  ) {
    this.token = storage?.getItem(TOKEN_KEY) ?? null;
  }

  get authenticated(): boolean {
    return this.token !== null;
  }

  setToken(token: string | null): void {
    this.token = token;
    if (token) this.storage?.setItem(TOKEN_KEY, token);
    else this.storage?.removeItem(TOKEN_KEY);
  }

  onUnauthorized(listener: () => void): () => void {
    this.unauthorizedListeners.add(listener);
    return () => this.unauthorizedListeners.delete(listener);
  }

  get<T>(path: string, query?: Query): Promise<T> {
    return this.json<T>('GET', `${path}${toQuery(query)}`);
  }

  post<T>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    return this.json<T>('POST', path, body ?? {}, headers);
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.json<T>('PATCH', path, body);
  }

  upload<T>(path: string, form: FormData): Promise<T> {
    return this.json<T>('POST', path, form);
  }

  /** Файл (CSV, PNG) с авторизацией: возвращает содержимое и имя из Content-Disposition. */
  async download(path: string, query?: Query): Promise<{ blob: Blob; fileName: string | null }> {
    const res = await this.send('GET', `${path}${toQuery(query)}`);
    if (!res.ok) throw await this.errorOf(res);
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const fileName = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? null;
    return { blob: await res.blob(), fileName };
  }

  private async json<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const res = await this.send(method, path, body, headers);
    if (!res.ok) throw await this.errorOf(res);
    if (res.status === 204) return null as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  private async send(
    method: string,
    path: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<Response> {
    const headers: Record<string, string> = { ...extra };
    if (this.token && !headers.Authorization) headers.Authorization = `Bearer ${this.token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, { method, headers, body: payload });
    } catch {
      throw new ApiError(0, 'network', 'Нет соединения');
    }
    if (res.status === 401 && !extra.Authorization) {
      this.setToken(null);
      for (const l of this.unauthorizedListeners) l();
    }
    return res;
  }

  private async errorOf(res: Response): Promise<ApiError> {
    try {
      const body = (await res.clone().json()) as {
        error?: { code: ErrorCode; message: string; details?: unknown };
      };
      if (body.error)
        return new ApiError(res.status, body.error.code, body.error.message, body.error.details);
    } catch {
      // не JSON
    }
    return new ApiError(
      res.status,
      res.status >= 500 ? 'INTERNAL_ERROR' : 'unknown',
      res.statusText,
    );
  }
}

const TOKEN_KEY = 'admin_token';

export const api = new AdminApi();

/** Сохранение скачанного файла через временную ссылку. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
