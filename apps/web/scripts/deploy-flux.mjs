// Called only by the trusted branch deploy job. Use an isolated D1 database.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const {
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
  GITHUB_SHA: revision,
  CLERK_SECRET_KEY,
  CLERK_ISSUER_URL,
  TURNSTILE_SECRET_KEY,
} = process.env;
if (!account || !token || !/^[a-f0-9]{40}$/.test(revision)) {
  throw new Error("Missing Cloudflare credentials or source revision");
}

const key = process.env.VITE_CLERK_PUBLISHABLE_KEY || "";
if (!/^pk_(test|live)_[A-Za-z0-9_=-]+$/.test(key))
  throw new Error("Invalid Clerk publishable key");
const hostname = Buffer.from(key.slice(8), "base64url")
  .toString("utf8")
  .replace(/\$$/, "");
if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(hostname))
  throw new Error("Invalid Clerk host");
const issuer = "https://" + hostname;
const name = "pebbly-flux";
const base = "https://api.cloudflare.com/client/v4/accounts/" + account;
async function api(path, payload) {
  const res = await fetch(base + path, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(
      path + " failed " + res.status + " " + JSON.stringify(data.errors),
    );
  }
  return data.result;
}

const list = await api("/d1/database?name=" + name);
let db = list.find((item) => item.name === name);
if (!db) db = await api("/d1/database", { name });
if (db.name !== name || !/^[0-9a-f-]{36}$/.test(db.uuid)) {
  throw new Error("Unexpected D1 response");
}
const config = "wrangler.flux.toml";
const template = readFileSync(config + ".in", "utf8");
writeFileSync(
  config,
  template
    .replace("__ISSUER__", issuer)
    .replace("__D1_UUID__", db.uuid)
    .replace("__REVISION__", revision),
);
const dir = mkdtempSync(join(tmpdir(), "flux-worker-"));
const secretsFile = join(dir, "secrets.json");
const secrets = Object.fromEntries(
  Object.entries({
    CLERK_SECRET_KEY,
    CLERK_ISSUER_URL,
    TURNSTILE_SECRET_KEY,
  }).filter(([, value]) => Boolean(value)),
);
function wrangler(...args) {
  const env = { ...process.env };
  for (const key of Object.keys(secrets)) delete env[key];
  execFileSync("node_modules/.bin/wrangler", [...args, "--config", config], {
    stdio: ["ignore", "inherit", "inherit"],
    env,
  });
}
try {
  const secretArgs = [];
  if (Object.keys(secrets).length) {
    writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
    secretArgs.push("--secrets-file", secretsFile);
  }
  wrangler("deploy", "--dry-run");
  wrangler("d1", "migrations", "apply", name, "--remote");
  wrangler("deploy", ...secretArgs);
} finally {
  rmSync(dir, { recursive: true, force: true });
  rmSync(config, { force: true });
}

const origin = "https://pebbly-flux.swastik.workers.dev";
for (let attempt = 0; attempt < 18; attempt++) {
  try {
    const r = await fetch(origin + "/api/flux/health", {
      signal: AbortSignal.timeout(8000),
    });
    const state = await r.json();
    if (r.ok && state.ok && state.revision === revision) {
      const denied = await fetch(origin + "/api/flux/actions", {
        method: "POST",
      });
      if (denied.status !== 401)
        throw new Error("Unexpected device auth status");
      console.log("Worker and D1 verified at " + origin + " for " + revision);
      if (!state.authConfigured) throw new Error("Clerk keys unavailable");
      console.log("Clerk signing keys verified");
      if (!state.managementConfigured)
        console.warn("::warning::Clerk management APIs need CLERK_SECRET_KEY");
      break;
    }
  } catch (error) {
    console.warn("Waiting for Worker rollout", error.message);
  }
  if (attempt === 17)
    throw new Error("Could not verify deployed revision and D1");
  await new Promise((resolve) => setTimeout(resolve, 5000));
}
