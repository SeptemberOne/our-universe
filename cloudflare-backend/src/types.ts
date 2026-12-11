export interface D1Meta {
  readonly changes?: number;
  readonly rows_read?: number;
  readonly rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  readonly results: T[];
  readonly success: boolean;
  readonly meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface R2ObjectBody {
  readonly body: ReadableStream | null;
  readonly size: number;
  readonly httpMetadata?: {
    readonly contentType?: string;
    readonly cacheControl?: string;
  };
}

export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
      };
    },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(keys: string | string[]): Promise<void>;
}

export interface Env {
  readonly DB: D1Database;
  readonly PHOTOS_BUCKET: R2Bucket;
  readonly AUTH_SIGNING_SECRET: string;
  readonly PHOTO_URL_SIGNING_SECRET: string;
  readonly RECOVERY_ADMIN_SECRET?: string;
  readonly VAPID_PUBLIC_KEY?: string;
  readonly VAPID_PRIVATE_KEY?: string;
  readonly VAPID_SUBJECT?: string;
  readonly PBKDF2_ITERATIONS?: string;
  readonly ALLOWED_ORIGINS?: string;
}

export interface AuthContext {
  readonly userId: string;
  readonly sessionId: string;
  readonly email: string;
}
