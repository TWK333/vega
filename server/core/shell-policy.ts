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

const GIT_ALWAYS_READONLY = new Set([
  "status", "log", "diff", "show", "rev-parse", "ls-files", "ls-tree", "ls-remote",
  "cat-file", "describe", "shortlog", "blame", "merge-base", "for-each-ref",
  "name-rev", "show-ref", "symbolic-ref", "rev-list", "count-objects", "help",
]);
const GIT_BRANCH_READONLY_FLAGS = new Set([
  "--show-current", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose",
  "-l", "--list", "-q", "--quiet", "--color", "--no-color", "--abbrev", "--no-abbrev",
  "--contains", "--no-contains", "--merged", "--no-merged", "--points-at",
]);
const FIND_UNSAFE_FLAGS = new Set([
  "-exec", "-execdir", "-ok", "-okdir", "-delete", "-fls", "-fprint", "-fprint0", "-fprintf",
]);
const ALWAYS_MUTATING_CMDS = new Set([
  // POSIX file / directory / archive mutation commands
  "rm", "rmdir", "mv", "cp", "mkdir", "touch", "chmod", "chown", "chgrp",
  "ln", "install", "dd", "truncate", "patch", "rsync", "scp", "tee",
  "unzip", "unrar", "7z", "7za", "gunzip", "bunzip2", "unxz", "mktemp", "shred", "unlink",
  // Windows / PowerShell mutation cmdlets & commands
  "remove-item", "ri", "del", "erase", "rd", "move-item", "mi", "copy-item", "cpi",
  "new-item", "ni", "set-content", "sc", "add-content", "ac", "out-file",
  "clear-content", "clc", "rename-item", "rni", "expand-archive", "compress-archive",
  "xcopy",
]);
const BUILD_TOOL_CMDS = new Set([
  "make", "cmake", "ninja", "mvn", "gradle", "gradlew", "./gradlew", "bazel", "msbuild",
]);
const NODE_PKG_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const NODE_PKG_READONLY_SUBS = new Set([
  "root", "ls", "list", "view", "info", "show", "outdated", "why", "search",
  "whoami", "help", "version", "explain", "licenses", "audit",
]);
const PY_PKG_MANAGERS = new Set(["pip", "pip3", "uv"]);
const PY_PKG_READONLY_SUBS = new Set(["list", "show", "freeze", "check", "search", "help", "version"]);
const CARGO_READONLY_SUBS = new Set(["metadata", "tree", "pkgid", "help", "version", "search", "locate-project"]);
const GO_READONLY_SUBS = new Set(["version", "env", "list", "doc", "help"]);
const SHELL_CONTROL_PREFIXES = new Set(["do", "then", "else", "elif", "!"]);
const VERSION_OR_HELP_FLAGS = new Set(["--version", "-v", "-V", "version", "--help", "-h"]);

function isNullSink(target: string | undefined): boolean {
  if (!target) return false;
  const t = target.toLowerCase();
  return t === "/dev/null" || t === "$null" || t === "nul";
}

function isSimpleFlagOnly(args: string[]): boolean {
  return args.length === 0 || args.every((a) => VERSION_OR_HELP_FLAGS.has(a));
}

/**
 * Robocopy is read-only ONLY when `/L` (list-only dry run) is present AND no log-writing switch
 * (`/LOG:`, `/LOG+:`, `/UNILOG:`, `/UNILOG+:`) or `/SAVE:` job-file switch is passed.
 * (Output redirections such as `> out.txt` are already rejected by `parseShellSegmentsForWriteCheck`.)
 */
export function isMutatingRobocopy(args: string[]): boolean {
  let listOnly = false;
  for (const raw of args) {
    const lower = raw.toLowerCase();
    if (lower === "/l") {
      listOnly = true;
      continue;
    }
    if (/^\/(?:uni)?log\+?(?::|$)/.test(lower) || /^\/save(?::|$)/.test(lower)) {
      return true;
    }
  }
  return !listOnly;
}

/**
 * Quote-aware splitter that splits a shell command into pipeline/list/subshell segments while
 * detecting non-null output redirections (returns null when a mutating redirect is found).
 * Supports shell control flow (`for`/`while`/`if`), subshells, and `$(...)` command substitutions
 * by splitting their inner commands into segments so mutating commands inside them are still caught.
 * When `opts.windows` is true, PowerShell backtick escapes (`` `t ``, `` `n ``, `` `" ``, line continuations)
 * inside and outside double quotes are treated as escape characters rather than POSIX command substitution.
 */
export function parseShellSegmentsForWriteCheck(command: string, opts?: { windows?: boolean }): string[][] | null {
  const s = command.trim();
  if (!s) return [];
  const windows = !!opts?.windows;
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
      if (windows) {
        if (ch === "`" && i + 1 < s.length) {
          buf += s[++i];
          continue;
        }
      } else if (ch === "\\" && i + 1 < s.length) {
        buf += s[++i];
        continue;
      }
      // Inspect $(...) inside double quotes as nested commands so `echo "$(rm -rf x)"` is caught.
      if (ch === "$" && s[i + 1] === "(") {
        let depth = 1;
        let j = i + 2;
        let innerQ: "" | "'" | '"' = "";
        while (j < s.length && depth > 0) {
          const c = s[j];
          if (innerQ === "'") {
            if (c === "'") innerQ = "";
          } else if (innerQ === '"') {
            if ((windows ? c === "`" : c === "\\") && j + 1 < s.length) { j += 2; continue; }
            if (c === '"') innerQ = "";
          } else {
            if ((windows ? c === "`" : c === "\\") && j + 1 < s.length) { j += 2; continue; }
            if (c === "'" || c === '"') innerQ = c;
            else if (c === "(") depth++;
            else if (c === ")") depth--;
          }
          j++;
        }
        if (depth === 0) {
          const inner = s.slice(i + 2, j - 1);
          const nested = parseShellSegmentsForWriteCheck(inner, opts);
          if (!nested) return null;
          segments.push(...nested);
          i = j - 1;
          continue;
        }
      }
      if (!windows && ch === "`") {
        const end = s.indexOf("`", i + 1);
        if (end > i) {
          const nested = parseShellSegmentsForWriteCheck(s.slice(i + 1, end), opts);
          if (!nested) return null;
          segments.push(...nested);
          i = end;
          continue;
        }
      }
      if (ch === '"') { quote = ""; continue; }
      buf += ch;
      continue;
    }

    // Outside quotes
    if (windows) {
      if (ch === "`" && i + 1 < s.length) {
        // PowerShell line continuation joins the next line into the same command segment.
        if (s[i + 1] === "\r" && s[i + 2] === "\n") {
          flushToken();
          i += 2;
          continue;
        }
        if (s[i + 1] === "\n") {
          flushToken();
          i += 1;
          continue;
        }
        inToken = true;
        buf += s[++i];
        continue;
      }
    } else if (ch === "\\" && i + 1 < s.length) {
      inToken = true;
      buf += s[++i];
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }
    if (!windows && ch === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i) {
        const nested = parseShellSegmentsForWriteCheck(s.slice(i + 1, end), opts);
        if (!nested) return null;
        segments.push(...nested);
        i = end;
        continue;
      }
    }
    if (ch === "$" && s[i + 1] === "(") {
      flushSegment();
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      flushSegment();
      continue;
    }

    // Output redirections: allow harmless redirects to /dev/null / $null / NUL and fd dups (2>&1, 1>&2).
    if ((ch === "1" || ch === "2" || ch === "&") && !inToken && s[i + 1] === ">") {
      const rest = s.slice(i);
      const safeRedir = /^(?:[12&]>>?\|?[ \t]*(?:\/dev\/null|\$null|nul)|2>&1|1>&2)(?=$|[\s;|&)\r\n])/i.exec(rest);
      if (safeRedir) {
        i += safeRedir[0].length - 1;
        continue;
      }
      return null;
    }
    if (ch === ">") {
      const rest = s.slice(i);
      const safeRedir = /^>>?\|?[ \t]*(?:\/dev\/null|\$null|nul)(?=$|[\s;|&)\r\n])/i.exec(rest);
      if (safeRedir) {
        i += safeRedir[0].length - 1;
        continue;
      }
      return null;
    }

    if (ch === "\r" || ch === "\n" || ch === ";") {
      flushSegment();
      continue;
    }
    if (ch === "|") {
      if (s[i + 1] === "|") i++;
      flushSegment();
      continue;
    }
    if (ch === "&") {
      if (s[i + 1] === "&") i++;
      flushSegment();
      continue;
    }
    if (ch === " " || ch === "\t") {
      flushToken();
      continue;
    }
    inToken = true;
    buf += ch;
  }
  flushSegment();
  return segments;
}

function isReadOnlyGitSegment(args: string[]): boolean {
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (VERSION_OR_HELP_FLAGS.has(a)) return args.length === 1;
    if (a === "-C" || a === "-c" || a === "--git-dir" || a === "--work-tree") { i += 2; continue; }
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
    const positionals = rest.filter((a) => !a.startsWith("-"));
    return positionals.length === 1;
  }
  return false;
}

function stripCommandPrefixes(tokens: string[]): string[] {
  let i = 0;
  while (i < tokens.length) {
    const raw = tokens[i];
    const lower = raw.toLowerCase();
    if (SHELL_CONTROL_PREFIXES.has(lower)) { i++; continue; }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(raw)) { i++; continue; }
    if (lower === "nohup" || lower === "time") { i++; continue; }
    if (lower === "command") {
      i++;
      while (i < tokens.length && /^-[pvV]+$/.test(tokens[i])) i++;
      continue;
    }
    if (lower === "env") {
      i++;
      while (i < tokens.length && (tokens[i].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i]))) i++;
      continue;
    }
    if (lower === "sudo") {
      i++;
      while (i < tokens.length && tokens[i].startsWith("-")) {
        const flag = tokens[i++];
        if (["-u", "-g", "-C", "-h", "-p", "-r", "-t"].includes(flag) && i < tokens.length) i++;
      }
      continue;
    }
    if (lower === "timeout") {
      i++;
      while (i < tokens.length && tokens[i].startsWith("-")) {
        const flag = tokens[i++];
        if (["-k", "-s", "--kill-after", "--signal"].includes(flag) && i < tokens.length) i++;
      }
      if (i < tokens.length) i++; // duration argument
      continue;
    }
    if (lower === "nice") {
      i++;
      if (i < tokens.length && tokens[i] === "-n") i += 2;
      else if (i < tokens.length && /^-\d+$/.test(tokens[i])) i++;
      continue;
    }
    if (lower === "stdbuf") {
      i++;
      while (i < tokens.length && tokens[i].startsWith("-")) {
        const flag = tokens[i++];
        if (["-i", "-o", "-e"].includes(flag) && i < tokens.length) i++;
      }
      continue;
    }
    break;
  }
  return tokens.slice(i);
}

function isMutatingSegment(rawTokens: string[]): boolean {
  const tokens = stripCommandPrefixes(rawTokens);
  if (!tokens.length) return false;
  const cmd = tokens[0].toLowerCase().replace(/^.*[/\\]/, "");
  const args = tokens.slice(1);

  if (ALWAYS_MUTATING_CMDS.has(cmd)) return true;
  if (cmd === "robocopy" || cmd === "robocopy.exe") return isMutatingRobocopy(args);

  if (cmd === "xargs") {
    let i = 0;
    while (i < args.length && args[i].startsWith("-")) {
      const flag = args[i++];
      if (["-I", "-L", "-n", "-P", "-d", "-s", "-a", "-E"].includes(flag) && i < args.length) i++;
    }
    return i < args.length ? isMutatingSegment(args.slice(i)) : false;
  }

  if (cmd === "sed") {
    return args.some((a) => a === "-i" || a === "--in-place" || a.startsWith("--in-place=") || /^-i.+/.test(a) || /^-[a-zA-Z]*i[a-zA-Z]*$/.test(a));
  }
  if (cmd === "perl") {
    return args.some((a) => a === "-i" || /^-i.+/.test(a) || /^-[a-zA-Z]*i[a-zA-Z]*$/.test(a));
  }
  if (cmd === "find") {
    return args.some((a) => FIND_UNSAFE_FLAGS.has(a));
  }
  if (cmd === "sort") {
    return args.some((a) => a === "-o" || (a.startsWith("-o") && a.length > 2) || a === "--output" || a.startsWith("--output="));
  }
  if (cmd === "rg" || cmd === "grep" || cmd === "egrep" || cmd === "fgrep" || cmd === "ag") {
    return args.some((a) => a === "--pre" || a.startsWith("--pre=") || a === "--pre-glob" || a.startsWith("--pre-glob="));
  }
  if (cmd === "tar") {
    if (isSimpleFlagOnly(args)) return false;
    const isListOnly = args.some((a) => a === "-t" || a === "--list" || (/^-?[a-zA-Z]+$/.test(a) && a.includes("t") && !/[xcru]/.test(a)));
    return !isListOnly;
  }
  if (cmd === "curl") {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-O" || a === "--remote-name" || a === "--remote-name-all" || a === "-T" || a === "--upload-file" || a.startsWith("--upload-file=")) return true;
      if (a === "-o" || a === "--output") {
        const target = args[i + 1];
        if (target !== "-" && !isNullSink(target)) return true;
        i++;
      } else if (a.startsWith("--output=")) {
        const target = a.slice("--output=".length);
        if (target !== "-" && !isNullSink(target)) return true;
      } else if (a.startsWith("-o") && a.length > 2) {
        const target = a.slice(2);
        if (target !== "-" && !isNullSink(target)) return true;
      }
    }
    return false;
  }
  if (cmd === "wget") {
    if (isSimpleFlagOnly(args) || args.includes("--spider")) return false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-O" || a === "--output-document") {
        const target = args[i + 1];
        if (target === "-" || isNullSink(target)) return false;
      } else if (a.startsWith("--output-document=")) {
        const target = a.slice("--output-document=".length);
        if (target === "-" || isNullSink(target)) return false;
      } else if (/^-[a-zA-Z]*O-$/.test(a)) {
        return false;
      }
    }
    return true;
  }

  if (cmd === "git") return !isReadOnlyGitSegment(args);

  if (NODE_PKG_MANAGERS.has(cmd)) {
    if (isSimpleFlagOnly(args)) return false;
    const sub = args.find((a) => !a.startsWith("-"))?.toLowerCase();
    if (!sub) return false;
    if (NODE_PKG_READONLY_SUBS.has(sub)) return false;
    if (sub === "config") {
      const sub2 = args.filter((a) => !a.startsWith("-"))[1]?.toLowerCase();
      return !(sub2 === "get" || sub2 === "list" || sub2 === "ls");
    }
    return true;
  }
  if (PY_PKG_MANAGERS.has(cmd)) {
    if (isSimpleFlagOnly(args)) return false;
    const sub = args.find((a) => !a.startsWith("-"))?.toLowerCase();
    if (!sub) return false;
    if (cmd === "uv" && sub === "pip") {
      const sub2 = args.filter((a) => !a.startsWith("-"))[1]?.toLowerCase();
      return !(sub2 && PY_PKG_READONLY_SUBS.has(sub2));
    }
    return !PY_PKG_READONLY_SUBS.has(sub);
  }
  if (cmd === "cargo") {
    if (isSimpleFlagOnly(args)) return false;
    const sub = args.find((a) => !a.startsWith("-"))?.toLowerCase();
    return !(sub && CARGO_READONLY_SUBS.has(sub));
  }
  if (cmd === "go") {
    if (isSimpleFlagOnly(args)) return false;
    const sub = args.find((a) => !a.startsWith("-"))?.toLowerCase();
    return !(sub && GO_READONLY_SUBS.has(sub));
  }
  if (cmd === "dotnet") {
    if (isSimpleFlagOnly(args) || args.every((a) => a === "--info" || a.startsWith("--list-"))) return false;
    return true;
  }
  if (BUILD_TOOL_CMDS.has(cmd)) {
    return !isSimpleFlagOnly(args);
  }

  return false;
}

// Loose write-blacklist check: returns true (no workspace lock needed) unless the command
// contains an explicit output redirection or known file-mutating / git-write / build command.
export function isReadOnlyShellProbe(command: string, opts?: { windows?: boolean }): boolean {
  const segments = parseShellSegmentsForWriteCheck(command, opts);
  if (!segments) return false;
  return !segments.some((seg) => isMutatingSegment(seg));
}

export function assertShellCommand(command: string) {
  assert(!desktopAutomation.test(command), SHELL_POLICY_ERROR);
}
