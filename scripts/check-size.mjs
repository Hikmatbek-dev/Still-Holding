// Fails when the JavaScript of a first page load exceeds 60 KB gzip.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT = 60 * 1024;
const dir = "dist/client/assets/";
const total = readdirSync(dir)
  .filter((f) => f.endsWith(".js"))
  .reduce((sum, f) => sum + gzipSync(readFileSync(dir + f)).length, 0);
console.log(`JS: ${(total / 1024).toFixed(1)} KB gzip (limit 60 KB)`);
if (total > LIMIT) process.exit(1);
