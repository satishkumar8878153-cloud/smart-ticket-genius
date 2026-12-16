// Preview the production build locally.
//
// The default build targets Cloudflare (Nitro's cloudflare-module preset),
// whose output `vite preview` cannot serve — it looks for
// dist/server/server.js, which that build never emits. So build with
// Nitro's node-server preset instead and run the emitted server directly.
// This only affects local preview; the normal `build` script is unchanged.
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Accept the usual preview flags: --port <n> / --host <h> (or --port=<n>).
const env = { ...process.env, NITRO_PRESET: "node-server" };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const [flag, inline] = args[i].split("=");
  if (flag === "--port") env.PORT = inline ?? args[++i];
  if (flag === "--host") env.HOST = inline ?? args[++i];
}

const viteBin = join(root, "node_modules", "vite", "bin", "vite.js");
const build = spawnSync(process.execPath, [viteBin, "build"], {
  cwd: root,
  env,
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status ?? 1);

const server = spawn(process.execPath, [join(root, ".output", "server", "index.mjs")], {
  cwd: root,
  env,
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 0));
