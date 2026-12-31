import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";

const LINTER = path.resolve(import.meta.dirname, "lint-ui.mjs");
const ASSETS = path.resolve(import.meta.dirname, "..", "assets");

function withFixture(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yushen-desktop-ui-test-"));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, "utf8");
    }
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function runLint(dir, extraArgs = []) {
  try {
    const stdout = execFileSync(process.execPath, [LINTER, dir, ...extraArgs], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, output: stdout };
  } catch (err) {
    return { ok: false, output: `${err.stdout || ""}${err.stderr || ""}` };
  }
}

const BASE_FIXTURE = {
  "tokens.css": fs.readFileSync(path.join(ASSETS, "tokens.css"), "utf8"),
  "scrollbars.css": fs.readFileSync(path.join(ASSETS, "scrollbars.css"), "utf8"),
  "workbench-shell.css": fs.readFileSync(path.join(ASSETS, "workbench-shell.css"), "utf8"),
  "main.tsx": `import "./tokens.css";\nimport "./scrollbars.css";\nimport "./workbench-shell.css";\nimport "./app.css";\nexport function App() { return <select className="ui-select"><option>A</option></select>; }\n`,
  "app.css": `.demo { color: var(--text-primary); font-size: var(--font-size-body); font-weight: 400; gap: var(--space-2); border-radius: var(--radius-sm); }\n`,
};

test("passes on clean baseline assets", () => {
  withFixture(BASE_FIXTURE, (dir) => {
    const res = runLint(dir);
    assert.equal(res.ok, true, res.output);
  });
});

test("rejects purple hex, bold font-weight, raw font-size, and 999px pill", () => {
  withFixture(
    {
      ...BASE_FIXTURE,
      "app.css": `
        .bad-purple { color: #7c3aed; }
        .bad-bold { font-weight: 600; font-size: 14px; }
        .bad-pill { border-radius: 999px; gap: 10px; }
      `,
    },
    (dir) => {
      const res = runLint(dir);
      assert.equal(res.ok, false);
      assert.match(res.output, /禁用紫色系色值/);
      assert.match(res.output, /禁止加粗/);
      assert.match(res.output, /6 档固定常量/);
      assert.match(res.output, /禁止使用大圆角胶囊气泡/);
      assert.match(res.output, /--space-1\.\.4/);
    },
  );
});

test("rejects Chromium-unsafe scrollbar-width, scrollbar-gutter: stable, and hardcoded sidebar offset", () => {
  withFixture(
    {
      ...BASE_FIXTURE,
      "scrollbars.css": `* { scrollbar-width: thin; }\n::-webkit-scrollbar { width: 10px; }\n::-webkit-scrollbar-thumb { border: 2px solid transparent; }\n`,
      "app.css": `.panel-scroll { scrollbar-gutter: stable; }\n.section { padding-right: calc(var(--space-4) - 11px); }\n`,
    },
    (dir) => {
      const res = runLint(dir);
      assert.equal(res.ok, false);
      assert.match(res.output, /@supports not selector\(::-webkit-scrollbar\)/);
      assert.match(res.output, /scrollbar-gutter: stable/);
      assert.match(res.output, /硬编码滚动条宽度扣减/);
    },
  );
});

test("rejects sealed horizontal divider, bordered inline status hint, and saturated solid toast", () => {
  withFixture(
    {
      ...BASE_FIXTURE,
      "app.css": `
        .panel-header { border-bottom: 1px solid var(--border); }
        .status-hint { border: 1px solid var(--border); background: var(--bg-subtle); }
        .toast-success { background: var(--success); }
      `,
    },
    (dir) => {
      const res = runLint(dir);
      assert.equal(res.ok, false);
      assert.match(res.output, /内部横线禁止顶死封口/);
      assert.match(res.output, /行内状态\/就绪提示禁止套边框/);
      assert.match(res.output, /Toast 轻提示禁止使用高饱和实心语义色块/);
    },
  );
});

test("rejects <select> without custom appearance: none", () => {
  withFixture(
    {
      "tokens.css": BASE_FIXTURE["tokens.css"],
      "scrollbars.css": BASE_FIXTURE["scrollbars.css"],
      "main.tsx": `import "./tokens.css";\nimport "./scrollbars.css";\nexport const X = () => <select><option>1</option></select>;\n`,
      "app.css": `.x { color: var(--text-primary); }\n`,
    },
    (dir) => {
      const res = runLint(dir);
      assert.equal(res.ok, false);
      assert.match(res.output, /检测到 <select> 控件但缺少 appearance: none/);
    },
  );
});
