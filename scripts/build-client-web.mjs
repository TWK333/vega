import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

const root = resolve(import.meta.dirname, "..");

/**
 * Build the Vega web frontend and copy the runtime bundle into local/resources/web
 * so Go embeds it directly into the native client binary.
 * Excludes clients/ (native downloads and extension zips) to avoid recursive bundling.
 */
export async function buildClientWeb({
  outDir = join(root, "local", "resources", "web"),
  skipViteBuild = false,
} = {}) {
  if (!skipViteBuild) {
    await build({ configFile: join(root, "web", "vite.config.js") });
  }
  const distDir = join(root, "web", "dist");
  if (!existsSync(join(distDir, "index.html"))) {
    throw new Error(`Missing built web bundle at ${distDir}`);
  }
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const entry of readdirSync(distDir, { withFileTypes: true })) {
    if (entry.name === "clients") continue;
    cpSync(join(distDir, entry.name), join(outDir, entry.name), { recursive: true });
  }
  return outDir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const skipViteBuild = process.argv.includes("--copy-only");
  await buildClientWeb({ skipViteBuild });
}
