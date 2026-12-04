import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import { resolve } from "node:path";

const exec = promisify(execFile);

export type Presence = {
  available: boolean;
  locked: boolean;
  idleMs: number;
  source: string;
  reason?: string;
  sampledAt?: number;
};

let cachedShell: { path: string; bin: string } | undefined;

export function resetWindowsShellCache() {
  cachedShell = undefined;
}

export function windowsShell(): string {
  if (process.env.VEGA_POWERSHELL) return process.env.VEGA_POWERSHELL;
  const pathEnv = process.env.PATH || "";
  if (cachedShell && cachedShell.path === pathEnv) return cachedShell.bin;
  const bin =
    pathEnv
      .split(";")
      .filter(Boolean)
      .map((dir) => resolve(dir, "pwsh.exe"))
      .find((candidate) => fs.existsSync(candidate)) || "powershell.exe";
  cachedShell = { path: pathEnv, bin };
  return bin;
}

// Read-only OS metadata. No desktop activation, synthetic input or UI automation.
// Persistent line-oriented loop: compiles the small user32.dll P/Invoke wrapper once per worker lifetime
// and answers each newline-delimited request id with one compact JSON line.
const windowsLoopScript = `$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;using System.Text;
public static class VegaPresence {
 [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO {public uint cbSize;public uint dwTime;}
 [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
 [DllImport("user32.dll",SetLastError=true)] static extern IntPtr OpenInputDesktop(uint flags,bool inherit,uint access);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr handle,int index,StringBuilder name,uint length,out uint needed);
 [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr handle);
 public static long Idle(){var info=new LASTINPUTINFO();info.cbSize=(uint)Marshal.SizeOf(info);if(!GetLastInputInfo(ref info))return -1;return (uint)((uint)Environment.TickCount-info.dwTime);}
 public static bool Locked(){var desktop=OpenInputDesktop(0,false,1);if(desktop==IntPtr.Zero)return true;try{var name=new StringBuilder(256);uint needed;if(!GetUserObjectInformation(desktop,2,name,512,out needed))return true;return !String.Equals(name.ToString(),"Default",StringComparison.OrdinalIgnoreCase);}finally{CloseDesktop(desktop);}}
}
'@
try { [Console]::OutputEncoding=[System.Text.Encoding]::UTF8 } catch {}
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -eq 'quit') { break }
  $sampled=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $idle=[VegaPresence]::Idle()
  $out=[pscustomobject]@{id=$line;sampledAt=$sampled;available=($idle -ge 0);locked=[VegaPresence]::Locked();idleMs=[Math]::Max(0,$idle);source='win32'}|ConvertTo-Json -Compress
  [Console]::Out.WriteLine($out)
  [Console]::Out.Flush()
}`;

export type PresenceWorkerOptions = {
  command: () => string;
  args?: string[];
  startupTimeoutMs?: number;
  queryTimeoutMs?: number;
  idleShutdownMs?: number;
};

type PendingQuery = {
  id: string;
  resolve: (value: Presence) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class PersistentPresenceWorker {
  private child?: ChildProcessWithoutNullStreams;
  private childCommand = "";
  private warmed = false;
  private buffer = "";
  private nextId = 0;
  private pending?: PendingQuery;
  private inflight?: Promise<Presence>;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private spawnCount = 0;

  constructor(private options: PresenceWorkerOptions) {}

  get spawns() {
    return this.spawnCount;
  }

  get pid() {
    return this.child?.pid;
  }

  query(): Promise<Presence> {
    if (this.inflight) return this.inflight;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
    const run = this.queryWithRetry().finally(() => {
      if (this.inflight === run) this.inflight = undefined;
      this.armIdleShutdown();
    });
    this.inflight = run;
    return run;
  }

  private async queryWithRetry(): Promise<Presence> {
    const cmd = this.options.command();
    if (this.child && this.childCommand !== cmd) this.close();
    const wasWarm = !!this.child && this.warmed;
    try {
      return await this.sendOnce(cmd);
    } catch (error) {
      this.close();
      // If a previously healthy resident worker crashed/exited mid-query, respawn once transparently.
      if (!wasWarm) throw error;
      return await this.sendOnce(this.options.command());
    }
  }

  private ensureChild(cmd: string): ChildProcessWithoutNullStreams {
    if (
      this.child &&
      this.child.exitCode === null &&
      !this.child.killed &&
      this.child.stdin.writable
    ) {
      return this.child;
    }
    this.close();
    const args = this.options.args ?? [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      windowsLoopScript,
    ];
    const child = spawn(cmd, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.spawnCount++;
    this.child = child;
    this.childCommand = cmd;
    this.warmed = false;
    this.buffer = "";
    // Keep the resident process from blocking clean Node shutdown when idle; active queries hold a ref'd timer.
    child.unref();
    (child.stdin as any)?.unref?.();
    (child.stdout as any)?.unref?.();
    (child.stderr as any)?.unref?.();
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.onStdout(child, chunk));
    child.stderr.on("data", () => {});
    child.stdin.on("error", () => {});
    child.on("error", (err) => this.failChild(child, err instanceof Error ? err : Error(String(err))));
    child.on("exit", (code, signal) =>
      this.failChild(child, Error(`Presence worker exited (${code ?? signal ?? "unknown"})`)),
    );
    return child;
  }

  private sendOnce(cmd: string): Promise<Presence> {
    const child = this.ensureChild(cmd);
    const id = String(++this.nextId);
    const timeoutMs = this.warmed
      ? (this.options.queryTimeoutMs ?? 3000)
      : (this.options.startupTimeoutMs ?? 6000);
    return new Promise<Presence>((resolveQuery, rejectQuery) => {
      const timer = setTimeout(() => {
        if (this.pending?.id !== id) return;
        this.pending = undefined;
        this.close();
        rejectQuery(Error("Presence worker query timed out"));
      }, timeoutMs);
      this.pending = { id, resolve: resolveQuery, reject: rejectQuery, timer };
      try {
        child.stdin.write(id + "\n");
      } catch (err: any) {
        clearTimeout(timer);
        if (this.pending?.id === id) this.pending = undefined;
        this.close();
        rejectQuery(err instanceof Error ? err : Error(String(err)));
      }
    });
  }

  private onStdout(child: ChildProcessWithoutNullStreams, chunk: string) {
    if (child !== this.child) return;
    this.buffer += chunk;
    if (this.buffer.length > 65536) {
      this.failChild(child, Error("Presence worker stdout overflow"));
      return;
    }
    let idx: number;
    while ((idx = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, "").trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line || !line.startsWith("{")) continue;
      let parsed: any;
      try {
        parsed = JSON.parse(line);
      } catch {
        this.failChild(child, Error("Invalid system presence JSON"));
        return;
      }
      const pending = this.pending;
      if (!pending) continue;
      if (parsed.id !== undefined && String(parsed.id) !== pending.id) continue;
      if (typeof parsed.idleMs !== "number" || typeof parsed.locked !== "boolean") {
        this.failChild(child, Error("Invalid system presence response"));
        return;
      }
      this.pending = undefined;
      clearTimeout(pending.timer);
      this.warmed = true;
      const presence: Presence = {
        available: typeof parsed.available === "boolean" ? parsed.available : parsed.idleMs >= 0,
        locked: parsed.locked,
        idleMs: Math.max(0, parsed.idleMs),
        source: typeof parsed.source === "string" ? parsed.source : "win32",
        ...(typeof parsed.sampledAt === "number" ? { sampledAt: parsed.sampledAt } : {}),
        ...(typeof parsed.reason === "string" ? { reason: parsed.reason } : {}),
      };
      pending.resolve(presence);
    }
  }

  private failChild(child: ChildProcessWithoutNullStreams, error: Error) {
    if (child !== this.child) return;
    const pending = this.pending;
    this.pending = undefined;
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.close();
  }

  private armIdleShutdown() {
    const idleMs = this.options.idleShutdownMs ?? 5 * 60 * 1000;
    if (!this.child || idleMs <= 0) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.idleTimer = undefined;
      if (!this.pending && !this.inflight) this.close();
    }, idleMs);
    this.idleTimer.unref?.();
  }

  close() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
    const pending = this.pending;
    this.pending = undefined;
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(Error("Presence worker closed"));
    }
    const child = this.child;
    this.child = undefined;
    this.childCommand = "";
    this.warmed = false;
    this.buffer = "";
    if (child) {
      try {
        if (child.stdin.writable) child.stdin.end("quit\n");
      } catch {}
      try {
        if (child.exitCode === null && !child.killed) child.kill();
      } catch {}
    }
  }
}

let windowsWorker: PersistentPresenceWorker | undefined;
let exitHookRegistered = false;

function getWindowsWorker(): PersistentPresenceWorker {
  if (!windowsWorker) {
    windowsWorker = new PersistentPresenceWorker({
      command: windowsShell,
      startupTimeoutMs: 6000,
      queryTimeoutMs: 3000,
      idleShutdownMs: 5 * 60 * 1000,
    });
    if (!exitHookRegistered) {
      exitHookRegistered = true;
      process.once("exit", () => {
        windowsWorker?.close();
      });
    }
  }
  return windowsWorker;
}

export function closeWindowsPresenceWorker() {
  windowsWorker?.close();
  windowsWorker = undefined;
}

export function linuxPresence(text: string, now = Date.now()): Presence {
  const values = Object.fromEntries(
    text
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
  if (!("LockedHint" in values) || !("IdleHint" in values))
    return {
      available: false,
      locked: true,
      idleMs: 0,
      source: "loginctl",
      reason: "Session idle/lock hints unavailable",
    };
  return {
    available: true,
    locked: values.LockedHint === "yes",
    idleMs:
      values.IdleHint === "yes"
        ? Math.max(0, now - Number(values.IdleSinceHint || 0) / 1000)
        : 0,
    source: "loginctl",
  };
}

export function isolatedBrowserPresence(
  platform: string,
  mode: string | undefined,
  now = Date.now(),
): Presence | undefined {
  if (mode !== "isolated") return;
  // A dedicated isolated/headless browser has no host desktop to seize or
  // unlock: its input events never reach the user session on any platform.
  return {
    available: true,
    locked: false,
    idleMs: now,
    sampledAt: now,
    source: "isolated-chromium",
    reason:
      "Dedicated private browser only; this does not report host desktop state",
  };
}

export async function systemPresence(): Promise<Presence> {
  const isolated = isolatedBrowserPresence(
    process.platform,
    process.env.VEGA_BROWSER_MODE,
  );
  if (isolated) return isolated;
  try {
    if (process.platform === "win32") {
      return await getWindowsWorker().query();
    }
    if (process.platform === "darwin") {
      const [idle, lock] = await Promise.all([
        exec("/usr/sbin/ioreg", ["-r", "-n", "IOHIDSystem", "-d", "1"], {
          timeout: 3000,
          maxBuffer: 65536,
        }),
        exec(
          "/usr/bin/osascript",
          [
            "-l",
            "JavaScript",
            "-e",
            "ObjC.import('CoreGraphics'); var s=ObjC.deepUnwrap($.CGSessionCopyCurrentDictionary()); JSON.stringify({locked:!!s.CGSSessionScreenIsLocked});",
          ],
          { timeout: 3000, maxBuffer: 65536 },
        ),
      ]);
      const ns = /"HIDIdleTime"\s*=\s*(\d+)/.exec(idle.stdout);
      if (!ns) throw Error("HID idle timer unavailable");
      return {
        available: true,
        locked: JSON.parse(lock.stdout).locked,
        idleMs: Number(ns[1]) / 1000000,
        source: "IOHIDSystem/CGSession",
      };
    }
    const session = process.env.XDG_SESSION_ID;
    if (!session) throw Error("No graphical login session");
    const { stdout } = await exec(
      "loginctl",
      [
        "show-session",
        session,
        "-p",
        "IdleHint",
        "-p",
        "LockedHint",
        "-p",
        "IdleSinceHint",
      ],
      { timeout: 3000, maxBuffer: 65536 },
    );
    return linuxPresence(stdout);
  } catch (e: any) {
    return {
      available: false,
      locked: true,
      idleMs: 0,
      source: process.platform,
      reason: "Cannot read OS idle/lock state; computer tasks remain queued",
    };
  }
}
