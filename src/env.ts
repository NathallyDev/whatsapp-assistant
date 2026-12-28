import { existsSync } from "node:fs";

/** Loads variables from .env when the file exists (local development). Real env vars win. */
export function loadDotEnv(path = ".env"): void {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}
