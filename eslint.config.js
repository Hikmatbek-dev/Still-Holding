import js from "@eslint/js";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["dist/", ".wrangler/", "**/*.gen.ts", "load/", "src/web/public/"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ["scripts/**"], languageOptions: { globals: { fetch: "readonly", console: "readonly", process: "readonly" } } },
);
