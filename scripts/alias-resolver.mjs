import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");

function typescriptFile(base) {
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  for (const extension of [".ts", ".tsx", ".mts", ".js"]) {
    if (fs.existsSync(base + extension)) return base + extension;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const file = typescriptFile(path.join(root, specifier.slice(2)));
    if (!file) throw new Error(`cannot resolve ${specifier}`);
    return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}
