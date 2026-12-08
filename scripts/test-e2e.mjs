import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

const viteFile = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
const playwrightFile = fileURLToPath(new URL("../node_modules/@playwright/test/cli.js", import.meta.url));
let server;
let baseUrl;

async function unusedPort() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(0, "127.0.0.1", resolve); });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startServer() {
  const port = await unusedPort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [viteFile, "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    stdio: "ignore",
    env: { ...process.env, VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
  });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { if ((await fetch(baseUrl)).ok) return; } catch { /* Vite is still starting. */ }
    if (server.exitCode !== null) throw new Error(`Vite exited early with code ${server.exitCode}.`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Vite did not start within 20 seconds.");
}

let testExitCode = 1;
try {
  await startServer();
  const args = [playwrightFile, "test", "--workers=1", "--reporter=line", ...process.argv.slice(2)];
  const runner = spawn(process.execPath, args, {
    stdio: "inherit",
    env: { ...process.env, PLAYWRIGHT_BASE_URL: baseUrl, VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
  });
  testExitCode = await new Promise((resolve, reject) => {
    runner.once("error", reject);
    runner.once("exit", (code) => resolve(code ?? 1));
  });
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  if (server && server.exitCode === null) server.kill();
}

process.exitCode = testExitCode;
