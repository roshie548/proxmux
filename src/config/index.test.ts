import { expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// The config paths are fixed at import time from HOME, so each case runs in a
// fresh bun process with its own HOME instead of importing the module in-process.
const MODULE = join(import.meta.dir, "index.ts");

function mode(path: string): number {
  return statSync(path).mode & 0o777;
}

function configDir(home: string): string {
  return join(home, ".config", "proxmux");
}

function configFile(home: string): string {
  return join(configDir(home), "config.json");
}

function runInHome(home: string, code: string): void {
  const script = join(home, "run.ts");
  writeFileSync(script, `import * as m from ${JSON.stringify(MODULE)};\n${code}\n`);
  const result = spawnSync(process.execPath, ["run", script], { env: { ...process.env, HOME: home } });
  if (result.status !== 0) {
    throw new Error(`bun run failed: ${result.stderr.toString()}`);
  }
}

function withHome(fn: (home: string) => void): void {
  const home = mkdtempSync(join(tmpdir(), "proxmux-test-"));
  try {
    fn(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function seedVulnerableInstall(home: string): void {
  mkdirSync(configDir(home), { recursive: true });
  writeFileSync(configFile(home), JSON.stringify({ host: "h", user: "u", tokenId: "t", tokenSecret: "old" }));
  chmodSync(configDir(home), 0o755);
  chmodSync(configFile(home), 0o644);
}

const DUMMY_CONFIG = "{ host: 'h', user: 'u', tokenId: 't', tokenSecret: 'new' }";

// chmod is a no-op on Windows, so POSIX mode bits are only meaningful elsewhere.
const posixOnly = process.platform === "win32" ? test.skip : test;

posixOnly("saveConfig creates a private directory and file", () => {
  withHome((home) => {
    runInHome(home, `m.saveConfig(${DUMMY_CONFIG});`);
    expect(mode(configDir(home))).toBe(0o700);
    expect(mode(configFile(home))).toBe(0o600);
  });
});

posixOnly("saveConfig repairs an existing world-readable install", () => {
  withHome((home) => {
    seedVulnerableInstall(home);
    runInHome(home, `m.saveConfig(${DUMMY_CONFIG});`);
    expect(mode(configDir(home))).toBe(0o700);
    expect(mode(configFile(home))).toBe(0o600);
  });
});

posixOnly("loadConfig repairs an existing world-readable install without a save", () => {
  withHome((home) => {
    seedVulnerableInstall(home);
    runInHome(home, "m.loadConfig();");
    expect(mode(configDir(home))).toBe(0o700);
    expect(mode(configFile(home))).toBe(0o600);
  });
});
