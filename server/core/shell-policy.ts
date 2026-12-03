import { assert } from "./util";

export const SHELL_POLICY_ERROR = "禁止通过命令执行网页交互或控制真实桌面；允许在原绑定客户端用命令冷启动 Chrome（不携带导航 URL），随后必须通过 browser_* 工具的扩展通道操作网页。网页填框和回车应使用 browser_act 的 fill/type/press，员工主会话先 switch_scene(scene=computer)。Chrome 已启动后扩展仍不可用，或需要原生对话框时请停止并交给用户处理，不得换脚本、编码、辅助程序或场景绕行。";

// shortcut: literal command checks are not a sandbox; use OS isolation to contain arbitrary executables.
const desktopAutomation = new RegExp([
  String.raw`\b(?:user32(?:\.dll)?|Set(?:Physical)?CursorPos|SendInput|mouse_event|keybd_event|SetForegroundWindow|ShowWindow(?:Async)?|BringWindowToTop|SwitchToThisWindow|(?:Post|Send|SendNotify)Message[AW]?|SendKeys|AppActivate|WScript\.Shell|UIAutomation(?:Client|Types)?|System\.Windows\.(?:Automation|Forms\.(?:Cursor|SendKeys)))\b`,
  String.raw`\b(?:pyautogui|pydirectinput|pynput|pywinauto|win32api|win32gui|AutoHotkey|AutoIt|xdotool|ydotool|wmctrl|cliclick|osascript|CGEventPost|AXUIElementPerformAction|robotjs|nut-js|webbrowser)\b`,
  String.raw`(?:\b(?:Start-Process|saps|start|Invoke-Item|ii|xdg-open|open|gio[ \t]+open|rundll32(?:\.exe)?)\b[ \t]+|\bProcess\]::Start[ \t]*\()[^\r\n;|]*(?:https?://|file://|about:|chrome:|url\.dll[ \t]*,[ \t]*FileProtocolHandler)`,
  String.raw`(?:^|[;&|(\r\n])[ \t]*&?[ \t]*(?:["'][^"'\r\n]*[\\/]|[^\s"';&|()]*[\\/])?["']?(?:chrome|msedge|firefox|brave|chromium|google-chrome)(?:\.exe)?["']?[ \t]+[^\r\n;|]*(?:https?://|file://|about:|chrome:)`,
  String.raw`\b(?:selenium|playwright|puppeteer|chromedriver|msedgedriver|geckodriver|chrome-remote-interface|Input\.(?:dispatchMouseEvent|dispatchKeyEvent|insertText))\b|--remote-debugging-(?:port|pipe)\b`,
  String.raw`-(?:enc|encodedcommand|encodedarguments)\b`,
].join("|"), "i");

const SAFE_READONLY_ABS_PREFIXES = ["/bin/", "/usr/bin/", "/usr/local/bin/", "/sbin/", "/usr/sbin/"];

function extractChildProjectDir(base: string, target: string): string | null {
  if (target === base) return null;
  if (!target.startsWith(base + "/")) return null;
  const parts = target.slice(base.length + 1).split("/").filter(Boolean);
  if (!parts.length) return null;
  if (parts[0] === "bots") {
    // <base>/bots/<emp>/chains/<tid>/... -> lock <base>/bots/<emp>/chains/<tid>
    if (parts[2] === "chains" && parts.length >= 4) return `${base}/bots/${parts[1]}/chains/${parts[3]}`;
    // <base>/bots/<emp>/shared/<repo>/... -> lock <base>/bots/<emp>/shared/<repo>
    if (parts[2] === "shared" && parts.length >= 4) return `${base}/bots/${parts[1]}/shared/${parts[3]}`;
    return null;
  }
  // If path points directly to a file in the container root (single segment with no trailing slash),
  // it does not identify a child project directory.
  if (parts.length < 2) return null;
  return `${base}/${parts[0]}`;
}

// Extracts an explicit leading target directory for workspace locking and rejects relative/wrong-platform
// directory changes (`cd` / `Set-Location` / `git -C`). Pathless, piped, and compound commands return null
// and fall back to device-scoped locking — unless `scopeCwd` is supplied for a cloud-isolated workspace
// and the command is provably confined to `scopeCwd` (no `..`, `~`, external paths, or mid-command `cd`).
export function explicitShellDirectory(
  command: string,
  windows: boolean,
  scopeCwd?: string,
  opts?: { containerRoot?: boolean },
): string | null {
  let script = command.trim();
  // Strip safe leading shell option / simple export preamble before checking leading cd / git -C.
  for (;;) {
    const strippedSet = script.replace(/^set(?:[ \t]+(?:-[a-z]+(?:[ \t]+[a-z]+)?))+[ \t]*(?:&&|;|\r?\n)\s*/, "");
    if (strippedSet !== script) { script = strippedSet; continue; }
    const strippedExport = !windows
      ? script.replace(/^export[ \t]+[A-Za-z_][A-Za-z0-9_]*=(?:'[^']*'|[^;&|\r\n$`]+)[ \t]*(?:&&|;|\r?\n)\s*/, "")
      : script;
    if (strippedExport !== script) { script = strippedExport; continue; }
    break;
  }
  const absolute = windows ? /^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i : /^\//;
  const error = "切换目录（cd / Set-Location / git -C）必须使用执行端的绝对路径，不依赖隐式当前目录。本步未执行";
  const prefix = /^(?:cd[ \t]+(?:-[LP][ \t]+)?(?:--[ \t]+)?|Set-Location[ \t]+(?:-LiteralPath[ \t]+|-Path[ \t]+)?|git[ \t]+-C[ \t]+)/i.exec(script);
  if (prefix) {
    const arg = /^(?:'([^']+)'|"([^"$`]+)"|([^\s;&|"'$`]+))(?=$|[\s;&|])/.exec(script.slice(prefix[0].length));
    const path = arg && (arg[1] || arg[2] || arg[3]);
    assert(path && absolute.test(path), error);
    return path;
  }
  if (!windows) {
    const tmpMkdir = /^mkdir[ \t]+-p[ \t]+(?:'([^']+)'|"([^"$`]+)"|([^\s;&|"'$`]+))[ \t]*(?:&&|;|\r?\n)/.exec(script);
    const tmpDir = tmpMkdir && (tmpMkdir[1] || tmpMkdir[2] || tmpMkdir[3]);
    if (tmpDir && /^\/tmp\/[^/\s]+/.test(tmpDir) && !/(?:^|[/\s'"])\.\.(?:$|[/\s'"])/.test(script)) {
      const withoutUrls = script.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"`]+/gi, " ");
      if (!/(?:^|[\s'"=<>])~(?:\/|[\s'"`]|$)/.test(withoutUrls)) {
        const absRefs = [...withoutUrls.matchAll(/(?:^|[\s=<>])['"]?(\/[^\s'"`;|&)]+)/g)].map((m) => m[1]);
        if (absRefs.length > 0 && absRefs.every((p) => p === "/tmp" || p.startsWith("/tmp/") || p === "/dev/null")) {
          return tmpDir;
        }
      }
    }
    const base = scopeCwd?.replace(/\/+$/, "");
    if (base && base.startsWith("/") && base.length > 1) {
      const withoutUrls = script.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"`]+/gi, " ");
      const hasTraversal = /(?:^|[/\s'"=])\.\.(?:$|[/\s'"])/.test(withoutUrls);
      const hasHome = /(?:^|[\s'"=<>])~(?:\/|[\s'"`]|$)/.test(withoutUrls);
      const hasMidDirChange = /(?:^|[;&|(\r\n])[ \t]*(?:cd|pushd|git[ \t]+-C)\b/i.test(withoutUrls);
      if (!hasTraversal && !hasHome && !hasMidDirChange) {
        const insideBase = (p: string) => p === base || p.startsWith(base + "/");
        const redirects = [...withoutUrls.matchAll(/>+?[ \t]*['"]?(\/[^\s'"`;|&)]+)/g)].map((m) => m[1]);
        const redirectsSafe = redirects.every((p) => p === "/dev/null" || insideBase(p));
        const absRefs = [...withoutUrls.matchAll(/(?:^|[\s=<>])['"]?(\/[^\s'"`;|&)]+)/g)].map((m) => m[1]);
        const refsSafe = absRefs.every((p) => p === "/dev/null" || insideBase(p) || SAFE_READONLY_ABS_PREFIXES.some((pre) => p.startsWith(pre)));
        if (redirectsSafe && refsSafe) {
          if (!opts?.containerRoot) return base;
          // For a multi-task container root (e.g. user workspace root), avoid claiming the container root
          // when the command actually targets a specific child project directory or unknown relative subpaths.
          const scopedRefs = [...redirects, ...absRefs].filter(
            (p) => p !== "/dev/null" && !SAFE_READONLY_ABS_PREFIXES.some((pre) => p.startsWith(pre)),
          );
          if (scopedRefs.length > 0) {
            const children = new Set<string>();
            for (const ref of scopedRefs) {
              const child = extractChildProjectDir(base, ref);
              if (!child) return null;
              children.add(child);
            }
            if (children.size === 1) return [...children][0];
            return null;
          }
          // No absolute workspace refs: allow container-root scoping only for flat commands (no relative subpaths like foo/bar).
          const withoutSafeDevNull = withoutUrls.replace(/\b[12]?>>?[ \t]*\/dev\/null\b/g, " ");
          const hasRelativeSubdirRef = /(?:^|[\s=<>'"])(?:\.\/)?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]/.test(withoutSafeDevNull);
          if (!hasRelativeSubdirRef) return base;
        }
      }
    }
  }
  return null;
}

const VERSION_PROBE_TOOLS = new Set([
  "node", "npm", "npx", "pnpm", "yarn", "bun",
  "python", "python3", "pip", "pip3",
  "go", "rustc", "cargo", "git", "java", "javac", "dotnet",
  "ruby", "php", "gcc", "clang", "cmake", "make",
  "docker", "kubectl", "gh", "pwsh", "powershell", "bash", "sh",
]);
const SIMPLE_READONLY_CMDS = new Set([
  "pwd", "whoami", "id", "hostname", "uname",
  "which", "where", "where.exe", "get-command",
  "ls", "ll", "dir", "stat", "file", "wc", "head", "tail", "cat", "nl",
  "cut", "uniq", "tr", "basename", "dirname", "realpath", "readlink",
  "du", "df", "tree", "echo", "true", "false",
]);
const GIT_ALWAYS_READONLY = new Set([
  "status", "log", "diff", "show", "rev-parse", "ls-files", "ls-tree",
  "cat-file", "describe", "shortlog", "blame", "merge-base", "for-each-ref",
  "name-rev", "show-ref", "symbolic-ref", "rev-list", "count-objects",
]);
const GIT_BRANCH_READONLY_FLAGS = new Set([
  "--show-current", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose",
  "-l", "--list", "-q", "--quiet", "--color", "--no-color", "--abbrev", "--no-abbrev",
  "--contains", "--no-contains", "--merged", "--no-merged", "--points-at",
]);
const FIND_UNSAFE_FLAGS = new Set([
  "-exec", "-execdir", "-ok", "-okdir", "-delete", "-fls", "-fprint", "-fprint0", "-fprintf",
]);

/**
 * Quote-aware splitter that splits a shell command into pipeline/list segments while rejecting
 * output redirections (other than harmless stderr/devnull redirects), command/process substitutions,
 * subshells, and background operators.
 */
function parseReadOnlyShellSegments(command: string): string[][] | null {
  const s = command.trim();
  if (!s) return null;
  const segments: string[][] = [];
  let tokens: string[] = [];
  let buf = "";
  let inToken = false;
  let quote: "" | "'" | '"' = "";
  const flushToken = () => {
    if (inToken) {
      tokens.push(buf);
      buf = "";
      inToken = false;
    }
  };
  const flushSegment = () => {
    flushToken();
    if (tokens.length) {
      segments.push(tokens);
      tokens = [];
    }
  };

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote === "'") {
      if (ch === "'") quote = "";
      else buf += ch;
      continue;
    }
    if (quote === '"') {
      if (ch === "\\" && i + 1 < s.length) {
        buf += s[++i];
        continue;
      }
      if (ch === "`") return null;
      if (ch === "$" && s[i + 1] === "(") return null;
      if (ch === '"') { quote = ""; continue; }
      buf += ch;
      continue;
    }

    // Outside quotes
    if (ch === "\\") {
      if (i + 1 >= s.length) return null;
      inToken = true;
      buf += s[++i];
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }
    if (ch === "`") return null;
    if (ch === "$" && s[i + 1] === "(") return null;
    if (ch === "(" || ch === ")") return null;
    if (ch === "<") return null;

    // Allow harmless stderr / fd-dup redirects: 2>/dev/null, 2> /dev/null, 2>$null, 2>&1, 1>&2
    if ((ch === "2" || ch === "1") && !inToken && s[i + 1] === ">") {
      const rest = s.slice(i);
      const safeRedir = /^(?:2>[ \t]*(?:\/dev\/null|\$null)|2>&1|1>&2)(?=$|[\s;|&)\r\n])/.exec(rest);
      if (safeRedir) {
        i += safeRedir[0].length - 1;
        continue;
      }
      return null;
    }
    if (ch === ">") return null;

    if (ch === "\r" || ch === "\n" || ch === ";") {
      if (ch === ";" && s[i + 1] === ";") return null;
      flushSegment();
      continue;
    }
    if (ch === "|") {
      if (s[i + 1] === "|") {
        flushSegment();
        i++;
        continue;
      }
      flushSegment();
      continue;
    }
    if (ch === "&") {
      if (s[i + 1] === "&") {
        flushSegment();
        i++;
        continue;
      }
      // Standalone '&' backgrounds a job or '&>' redirects.
      return null;
    }
    if (ch === " " || ch === "\t") {
      flushToken();
      continue;
    }
    inToken = true;
    buf += ch;
  }
  if (quote) return null;
  flushSegment();
  return segments.length ? segments : null;
}

function isReadOnlyGitSegment(args: string[]): boolean {
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (a === "--version" || a === "-v" || a === "-V" || a === "version") return args.length === 1;
    if (a === "-C") { i += 2; continue; }
    if (a === "--no-pager" || a === "-P" || a === "--no-optional-locks" || a === "--bare") { i++; continue; }
    if (a.startsWith("-")) return false;
    break;
  }
  const sub = args[i];
  if (!sub) return false;
  const rest = args.slice(i + 1);
  if (GIT_ALWAYS_READONLY.has(sub)) {
    if (sub === "diff" && rest.some((a) => a === "--output" || a.startsWith("--output="))) return false;
    return true;
  }
  if (sub === "branch") {
    return rest.every((a) =>
      GIT_BRANCH_READONLY_FLAGS.has(a) ||
      /^--(?:sort|format|contains|no-contains|merged|no-merged|points-at|abbrev)=/.test(a),
    );
  }
  if (sub === "remote") {
    if (rest.length === 0) return true;
    if (rest.every((a) => a === "-v" || a === "--verbose")) return true;
    return rest[0] === "show" || rest[0] === "get-url";
  }
  if (sub === "worktree") return rest[0] === "list";
  if (sub === "tag") {
    if (rest.length === 0) return true;
    if (rest.some((a) => ["-d", "--delete", "-f", "--force", "-a", "--annotate", "-s", "--sign", "-u", "-m", "--message"].includes(a))) return false;
    return rest[0] === "-l" || rest[0] === "--list" || rest[0].startsWith("-n");
  }
  if (sub === "stash") return rest[0] === "list" || rest[0] === "show";
  if (sub === "config") {
    const hasReadFlag = rest.some((a) => ["--get", "--get-all", "--list", "-l", "--show-origin", "--show-scope"].includes(a));
    const hasWriteFlag = rest.some((a) => ["--add", "--unset", "--unset-all", "--replace-all", "--rename-section", "--remove-section", "-e", "--edit"].includes(a));
    if (!hasReadFlag || hasWriteFlag) return false;
    if (rest.includes("--list") || rest.includes("-l")) return true;
    // `--get <key>` must not pass a second positional value argument.
    const positionals = rest.filter((a) => !a.startsWith("-"));
    return positionals.length === 1;
  }
  return false;
}

function isReadOnlySegment(tokens: string[]): boolean {
  if (!tokens.length) return false;
  const rawCmd = tokens[0];
  const cmd = rawCmd.toLowerCase();
  const args = tokens.slice(1);

  if (cmd === "set") {
    return args.length > 0 && args.every((a, idx) => /^-[a-z]+$/.test(a) || (idx > 0 && args[idx - 1] === "-o" && /^[a-z]+$/.test(a)));
  }
  if (cmd === "cd" || cmd === "set-location") return args.length >= 1;
  if (cmd === "command") return args[0] === "-v" && args.length >= 2;
  if (cmd === "printf") return !args.some((a) => a === "-v");
  if (SIMPLE_READONLY_CMDS.has(cmd)) return true;
  if (cmd === "sort") return !args.some((a) => a === "-o" || a.startsWith("-o") && a.length > 2 || a === "--output" || a.startsWith("--output="));
  if (cmd === "rg" || cmd === "grep" || cmd === "egrep" || cmd === "fgrep" || cmd === "ag") {
    return !args.some((a) => a === "--pre" || a.startsWith("--pre=") || a === "--pre-glob" || a.startsWith("--pre-glob="));
  }
  if (cmd === "find") return !args.some((a) => FIND_UNSAFE_FLAGS.has(a));
  if (cmd === "git") return isReadOnlyGitSegment(args);
  if (cmd === "npm" && args[0] === "root" && args.slice(1).every((a) => a === "-g" || a === "--global")) return true;
  if (VERSION_PROBE_TOOLS.has(cmd) && args.length === 1 && ["--version", "-v", "-V", "version"].includes(args[0])) return true;
  return false;
}

// Provably side-effect-free read-only shell probes and inspection commands that never mutate any workspace
// and therefore do not need to contend on a workspace write lock.
export function isReadOnlyShellProbe(command: string): boolean {
  const segments = parseReadOnlyShellSegments(command);
  if (!segments) return false;
  return segments.every((seg) => isReadOnlySegment(seg));
}

export function assertShellCommand(command: string) {
  assert(!desktopAutomation.test(command), SHELL_POLICY_ERROR);
}
