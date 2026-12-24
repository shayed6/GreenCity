export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: {
    changes?: number;
    last_row_id?: number;
    duration?: number;
  };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface Env {
  DB: D1Database;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  FIREBASE_PROJECT_ID?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
  TURNSTILE_SECRET_KEY?: string;
  DEFAULT_COINS_PER_BDT?: string;
  MIN_RECHARGE_BDT?: string;
  DAILY_CHECKIN_COIN_CENTS?: string;
  QUIZ_REWARD_COIN_CENTS?: string;
  QUIZ_DAILY_LIMIT?: string;
}
