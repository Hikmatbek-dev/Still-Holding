import js from "@eslint/js";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["dist/", ".wrangler/", "**/*.gen.ts", "load/", "reel/", "src/web/public/"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ["scripts/**", "api/**"], languageOptions: { globals: { crypto: "readonly", Buffer: "readonly", fetch: "readonly", URL: "readonly", Request: "readonly", console: "readonly", process: "readonly" } } },
);
