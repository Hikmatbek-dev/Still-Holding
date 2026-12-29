export interface Env {
  ASSETS: Fetcher;
  ENVIRONMENT: "dev" | "staging" | "production";
  DOMAIN: string;
}
