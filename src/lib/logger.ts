export interface LogContext {
  requestId?: string;
  app?: string;
  action?: string;
  [key: string]: unknown;
}

export function createLogger(context: LogContext) {
  return {
    info: (message: string, data?: Record<string, unknown>) => {
      console.log(
        JSON.stringify({
          level: "info",
          timestamp: new Date().toISOString(),
          message,
          ...context,
          ...data,
        }),
      );
    },
    error: (message: string, error?: Error, data?: Record<string, unknown>) => {
      console.error(
        JSON.stringify({
          level: "error",
          timestamp: new Date().toISOString(),
          message,
          ...context,
          error: error?.message,
          stack: error?.stack,
          ...data,
        }),
      );
    },
    warn: (message: string, data?: Record<string, unknown>) => {
      console.warn(
        JSON.stringify({
          level: "warn",
          timestamp: new Date().toISOString(),
          message,
          ...context,
          ...data,
        }),
      );
    },
  };
}

export type Logger = ReturnType<typeof createLogger>;
