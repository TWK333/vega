import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatToolText, formatToolValue } from "../web/src/tool-format.js";

test("formats compact JSON tool results and renders escaped newlines, carriage returns, tabs and backslashes", () => {
  const gitStatus = JSON.stringify({
    output: "git@git.tencent.com:databrain/front/databrain-pc-home-v2.git\n# branch.oid 1cf836314f0bac87810e0e75340c65b4501b8ee9\n# branch.head (detached)\n",
    truncated: false,
    exitCode: 0,
  });
  assert.equal(
    formatToolText(gitStatus),
    [
      "{",
      '  "output": """',
      "    git@git.tencent.com:databrain/front/databrain-pc-home-v2.git",
      "    # branch.oid 1cf836314f0bac87810e0e75340c65b4501b8ee9",
      "    # branch.head (detached)",
      '  """,',
      '  "truncated": false,',
      '  "exitCode": 0',
      "}",
    ].join("\n"),
  );

  const gitPush = JSON.stringify({
    output: "From /repo\nremote: \rremote: push-check: 2 (\\)\rremote: done\n\tHEAD:refs/heads/develop\t51ba..1cf8\n",
    exitCode: 0,
  });
  const formattedPush = formatToolText(gitPush);
  assert.equal(
    formattedPush,
    [
      "{",
      '  "output": """',
      "    From /repo",
      "    remote: ",
      "    remote: push-check: 2 (\\)",
      "    remote: done",
      "    \tHEAD:refs/heads/develop\t51ba..1cf8",
      '  """,',
      '  "exitCode": 0',
      "}",
    ].join("\n"),
  );
  assert(!formattedPush.includes("\\n") && !formattedPush.includes("\\r") && !formattedPush.includes("\\t"));
});

test("pretty-prints ordinary JSON objects and arrays and expands embedded JSON strings", () => {
  const simple = JSON.stringify({ ok: true, count: 2, items: [{ id: "1" }, { id: "2" }], empty: {}, list: [] });
  assert.equal(formatToolText(simple), JSON.stringify(JSON.parse(simple), null, 2));

  const nested = JSON.stringify({
    content: [{ type: "text", text: JSON.stringify({ status: "ok", log: "line 1\n\nline 2\n" }) }],
  });
  assert.equal(
    formatToolText(nested),
    [
      "{",
      '  "content": [',
      "    {",
      '      "type": "text",',
      '      "text": {',
      '        "status": "ok",',
      '        "log": """',
      "          line 1",
      "",
      "          line 2",
      '        """',
      "      }",
      "    }",
      "  ]",
      "}",
    ].join("\n"),
  );
});

test("renders tabs in single-line strings without corrupting escaped backslashes", () => {
  const payload = JSON.stringify({ cols: "a\tb\tc", winPath: "C:\\temp\\notes" });
  assert.equal(
    formatToolText(payload),
    [
      "{",
      '  "cols": "a\tb\tc",',
      '  "winPath": "C:\\\\temp\\\\notes"',
      "}",
    ].join("\n"),
  );
});

test("handles prefixed/suffixed receipt JSON, top-level JSON strings, and plain text safely", () => {
  assert.equal(
    formatToolText('[m12] {"output":"a\\nb","ok":true}'),
    [
      "[m12]",
      "{",
      '  "output": """',
      "    a",
      "    b",
      '  """,',
      '  "ok": true',
      "}",
    ].join("\n"),
  );

  assert.equal(
    formatToolText('[{"a":1}]\n[truncated notice]'),
    [
      "[",
      "  {",
      '    "a": 1',
      "  }",
      "]",
      "[truncated notice]",
    ].join("\n"),
  );

  assert.equal(formatToolText(JSON.stringify("first\nsecond\tthird")), "first\nsecond\tthird");
  assert.equal(formatToolText("工具结果\r\nC:\\new\\file"), "工具结果\nC:\\new\\file");
  assert.equal(formatToolText('{"broken": true'), '{"broken": true');
  assert.equal(formatToolText(""), "");
});

test("formatToolValue formats call arguments with multiline strings and guards circular references", () => {
  assert.equal(
    formatToolValue({ command: "set -eu\ngit status\n", timeout: 30 }),
    [
      "{",
      '  "command": """',
      "    set -eu",
      "    git status",
      '  """,',
      '  "timeout": 30',
      "}",
    ].join("\n"),
  );
  const circular: Record<string, unknown> = { name: "loop" };
  circular.self = circular;
  assert.doesNotThrow(() => formatToolValue(circular));
});

test("tool detail views use the shared formatter", () => {
  assert(readFileSync("web/src/ToolSteps.vue", "utf8").includes("formatToolText(m.text)"));
  const phase = readFileSync("web/src/AgentPhaseDetails.vue", "utf8");
  assert(phase.includes("formatToolValue(c.arguments)") && phase.includes("formatToolText(m.text)"));
  const session = readFileSync("web/src/EmployeeSessionView.vue", "utf8");
  assert(session.includes("formatToolText(message.text)") && session.includes("formatToolValue(message.calls)"));
});
