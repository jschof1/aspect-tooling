export function getEnvVar(env: unknown, key: string): string {
  const record = env as Record<string, unknown>;
  const value = record[key];
  if (!value || typeof value !== "string") {
    throw new Error(`Missing environment variable: ${key}`);
  }
  return value;
}

export function getOptionalEnvVar(
  env: unknown,
  key: string,
): string | undefined {
  const record = env as Record<string, unknown>;
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}
