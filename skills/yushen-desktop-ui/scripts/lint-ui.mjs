#!/usr/bin/env node
/**
 * Universal Zero-Dependency Desktop/PC UI Lint Gate (v0.2)
 *
 * Enforces:
 *   1. colors      — monochrome + single restrained accent, zero purple, no raw literals outside tokens
 *   2. typography  — closed 6-step :root font-size constants, universal font-weight: 400, no raw px/rem/em font-size
 *   3. spacing     — 4px grid tokens (--space-1..4) for gap, zero paragraph margin stacking
 *   4. radii       — semantic radius tokens, anti-bubble ban on 999px pills on interactive controls/badges
 *   5. scrollbars  — single centralized scrollbars.css, Chromium-safe @supports guard for scrollbar-width,
 *                    no scrollbar-gutter: stable or hardcoded calc(var(--space-4) - Npx) hacks in sidebars
 *   6. dividers    — internal horizontal borders inside rounded panes MUST use inset border-image (never seal outer corners)
 *   7. select      — custom <select> rules must set appearance: none with right padding for chevron clearance
 *   8. hygiene     — zero !important in UI chrome, zero inline style overrides for visual tokens
 *
 * Usage:
 *   node lint-ui.mjs <srcDir> [--tokens <tokensFile>] [--exempt <comma-separated-basenames>]
 */

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const srcDir = path.resolve(args[0] || "src");
let tokensArg = null;
const exemptFiles = new Set();

for (let i = 1; i < args.length; i++) {
  if (args[i] === "--tokens" && args[i + 1]) {
    tokensArg = path.resolve(args[++i]);
  } else if (args[i] === "--exempt" && args[i + 1]) {
    for (const name of args[++i].split(",").map((s) => s.trim()).filter(Boolean)) {
      exemptFiles.add(name);
    }
  }
}

const REQUIRED_FONT_TOKENS = {
  "--font-size-micro": "11px",
  "--font-size-body": "12px",
  "--font-size-section": "13px",
  "--font-size-panel": "14px",
  "--font-size-dialog": "16px",
  "--font-size-glyph": "28px",
};

const REQUIRED_SPACE_TOKENS = {
  "--space-1": "4px",
  "--space-2": "8px",
  "--space-3": "12px",
  "--space-4": "16px",
};

const REQUIRED_RADIUS_TOKENS = {
  "--radius-sm": "4px",
  "--radius-lg": "8px",
};

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(css|tsx|jsx|ts|js)$/i.test(entry.name) && !/\.test\.[jt]sx?$/i.test(entry.name) && !/\.spec\.[jt]sx?$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripCssCommentsPreserveLines(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

function hexToHsl(hex) {
  let h = hex.replace("#", "").trim();
  if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map((c) => c + c).join("");
  if (h.length === 8) h = h.slice(0, 6);
  if (h.length !== 6) return null;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;
  return { h: hue, s: s * 100, l: l * 100 };
}

function isPurpleHex(hex) {
  const hsl = hexToHsl(hex);
  if (!hsl) return false;
  return hsl.h >= 248 && hsl.h <= 325 && hsl.s >= 14 && hsl.l >= 10 && hsl.l <= 96;
}

function parseCssRules(rawCss) {
  const rawLines = rawCss.split(/\r?\n/);
  const cleaned = stripCssCommentsPreserveLines(rawCss);
  const rules = [];
  let i = 0;
  let line = 1;
  const len = cleaned.length;

  function advanceTo(idx) {
    while (i < idx) {
      if (cleaned[i] === "\n") line++;
      i++;
    }
  }

  function parseBlock(blockEnd, ctx = { specialMedia: false, inNoWebkitSupport: false }) {
    let buf = "";
    let bufStartLine = line;
    while (i < blockEnd) {
      const ch = cleaned[i];
      if (ch === "\n") {
        line++;
        buf += ch;
        i++;
        continue;
      }
      if (ch === "{") {
        const header = buf.trim();
        const headerLine = bufStartLine;
        buf = "";
        i++;
        let depth = 1;
        const bodyStart = i;
        const bodyStartLine = line;
        let scan = i;
        while (scan < blockEnd && depth > 0) {
          if (cleaned[scan] === "{") depth++;
          else if (cleaned[scan] === "}") depth--;
          if (depth > 0) scan++;
        }
        const bodyEnd = scan;
        if (header.startsWith("@media") || header.startsWith("@supports") || header.startsWith("@container") || header.startsWith("@layer")) {
          const isPrintOrMotion = /@media\s+[^{]*(print|prefers-reduced-motion|forced-colors)/i.test(header);
          const isNoWebkit = /@supports\s+not\s+selector\s*\(\s*::-webkit-scrollbar\s*\)/i.test(header);
          parseBlock(bodyEnd, {
            specialMedia: ctx.specialMedia || isPrintOrMotion,
            inNoWebkitSupport: ctx.inNoWebkitSupport || isNoWebkit,
          });
          advanceTo(bodyEnd + 1);
        } else if (header.startsWith("@keyframes") || header.startsWith("@-webkit-keyframes") || header.startsWith("@font-face")) {
          advanceTo(bodyEnd + 1);
        } else {
          const bodyText = cleaned.slice(bodyStart, bodyEnd);
          const decls = [];
          let curLine = bodyStartLine;
          for (const part of bodyText.split(";")) {
            const trimmed = part.trim();
            const leadingNewlines = (part.match(/^[\s\S]*?(?=\S|$)/)?.[0].match(/\n/g) || []).length;
            const declLine = curLine + leadingNewlines;
            curLine += (part.match(/\n/g) || []).length;
            if (!trimmed || trimmed.startsWith("@")) continue;
            const colon = trimmed.indexOf(":");
            if (colon <= 0) continue;
            const prop = trimmed.slice(0, colon).trim().toLowerCase();
            const value = trimmed.slice(colon + 1).trim();
            decls.push({ prop, value, line: declLine, rawLine: rawLines[declLine - 1] || "" });
          }
          rules.push({
            selector: header,
            startLine: headerLine,
            decls,
            specialMedia: ctx.specialMedia,
            inNoWebkitSupport: ctx.inNoWebkitSupport,
          });
          advanceTo(bodyEnd + 1);
        }
        bufStartLine = line;
        continue;
      }
      if (ch === ";") {
        buf = "";
        i++;
        bufStartLine = line;
        continue;
      }
      if (buf.trim() === "" && /\S/.test(ch)) bufStartLine = line;
      buf += ch;
      i++;
    }
  }

  parseBlock(len);
  return rules;
}

const files = walkFiles(srcDir);
const cssFiles = files.filter((f) => f.endsWith(".css"));
const scriptFiles = files.filter((f) => /\.(tsx|jsx|ts|js)$/i.test(f));

const tokensFile =
  tokensArg ||
  cssFiles.find((f) => path.basename(f) === "tokens.css") ||
  cssFiles.find((f) => path.basename(f) === "workbench.css") ||
  cssFiles.find((f) => path.basename(f) === "styles.css");

const scrollbarFiles = cssFiles.filter((f) => path.basename(f) === "scrollbars.css");

const errors = [];
const report = (rule, file, line, msg) => {
  const rel = path.relative(srcDir, file);
  errors.push(`[${rule}] ${rel}:${line}  ${msg}`);
};

const foundTokens = new Map();
let rootHasBodyFont = false;
let rootHasWeight400 = false;
let rootHasNoSynth = false;
let scrollbarsImported = false;

// Internal horizontal pane header / action bar / toolbar selectors that must inset horizontal borders
// Match only the bar container itself (not inner buttons/links like `.workspace-tabs button`).
const INSET_DIVIDER_SELECTOR = /\.(?:[\w-]*(?:pane-header|pane-footer|pane-head|pane-foot|pane-action-bar|panel-header|panel-footer|sidebar-heading|sidebar-header|toolbar|workspace-tabs|action-bar|left-action|right-action|task-fixed))(?::[\w-]+)?$/;

// Inline readiness/status rows must stay borderless & transparent (no bordered notice box/bubble)
const INLINE_ROW_NO_BOX_SELECTOR = /\.(?:[\w-]*(?:readiness|status-hint|inline-notice|hint-bar))(?::[\w-]+)?$/;

// Toast / snackbar containers must use neutral surface + subtle semantic border/accent, never saturated solid fills
const TOAST_SELECTOR = /\.(?:[\w-]*toast[\w-]*|snackbar)(?:\.[\w-]+)*$/;

let hasCustomSelectAppearance = false;
let hasSelectElementInTsx = false;

for (const file of cssFiles) {
  const base = path.basename(file);
  if (exemptFiles.has(base)) continue;
  const raw = fs.readFileSync(file, "utf8");
  const isTokensFile = tokensFile && path.resolve(file) === path.resolve(tokensFile);
  const isScrollbarFile = base === "scrollbars.css";

  if (/@import\s+["'][^"']*scrollbars\.css["']/i.test(raw)) {
    scrollbarsImported = true;
  }

  if (!isScrollbarFile) {
    const lines = raw.split(/\r?\n/);
    lines.forEach((l, idx) => {
      if (/@ui-lint-ignore/.test(l)) return;
      if (/::-webkit-scrollbar\b|\bscrollbar-(?:width|color)\s*:/i.test(l)) {
        report("scrollbars", file, idx + 1, "滚动条样式必须集中定义在唯一的 scrollbars.css 中");
      }
    });
  } else {
    if (!/width:\s*10px/.test(raw) || !/border:\s*2px\s+solid\s+transparent/.test(raw)) {
      report("scrollbars", file, 1, "scrollbars.css 须遵循 10px 轨道 + 2px 透明边距（6px 可见滑块）规范");
    }
  }

  const rules = parseCssRules(raw);
  for (const rule of rules) {
    const isRoot = rule.selector.split(",").some((s) => s.trim() === ":root");
    const isThemeOverride = /html\[data-theme=/i.test(rule.selector);
    const isTokenBlock = isTokensFile && (isRoot || isThemeOverride);

    // Check inset horizontal dividers on pane chrome rules
    const hasHorizBorder = rule.decls.some(
      (d) =>
        (d.prop === "border-bottom" || d.prop === "border-top") &&
        !/^(?:0|0px|none)$/i.test(d.value) &&
        !/@ui-lint-ignore/.test(d.rawLine),
    );
    const hasBorderImage = rule.decls.some((d) => d.prop === "border-image" && !/^none$/i.test(d.value));
    const targetsPaneBar = rule.selector.split(",").some((s) => INSET_DIVIDER_SELECTOR.test(s.trim()));
    if (hasHorizBorder && !hasBorderImage && targetsPaneBar) {
      report(
        "dividers",
        file,
        rule.startLine,
        `${rule.selector} 圆角面板内部横线禁止顶死封口，请配 border-image 两端退让 4px（参考 workbench-shell.css --divider-inset-h）`,
      );
    }

    // Inline readiness rows must not be wrapped in bordered/tinted boxes
    const targetsInlineNoBox = rule.selector.split(",").some((s) => INLINE_ROW_NO_BOX_SELECTOR.test(s.trim()));
    if (targetsInlineNoBox) {
      const hasBoxChrome = rule.decls.some(
        (d) =>
          !/@ui-lint-ignore/.test(d.rawLine) &&
          ((/^border(?:-color)?$/.test(d.prop) && !/^(?:0|0px|none)$/i.test(d.value)) ||
            (/^background(?:-color)?$/.test(d.prop) && !/^(?:none|transparent)$/i.test(d.value))),
      );
      if (hasBoxChrome) {
        report(
          "radii",
          file,
          rule.startLine,
          `${rule.selector} 行内状态/就绪提示禁止套边框或底色盒子（大气泡），请用无边框透明底的纯文字 + 链接单行`,
        );
      }
    }

    // Toast containers must not use solid saturated semantic fills (success/danger/warning/accent)
    const targetsToast = rule.selector.split(",").some((s) => TOAST_SELECTOR.test(s.trim()));
    if (targetsToast) {
      const hasSolidSemanticFill = rule.decls.some(
        (d) =>
          !/@ui-lint-ignore/.test(d.rawLine) &&
          /^background(?:-color)?$/.test(d.prop) &&
          /var\(--(?:success|danger|warning|accent)\)/.test(d.value),
      );
      if (hasSolidSemanticFill) {
        report(
          "colors",
          file,
          rule.startLine,
          `${rule.selector} Toast 轻提示禁止使用高饱和实心语义色块背景，请用 --bg-surface 搭配细边框与左侧 3px 语义色条`,
        );
      }
    }

    // Track whether project defines custom <select> styling with appearance: none
    const stylesSelect = rule.selector
      .split(",")
      .some((s) => /(?:^|[\s>+~])(?:select(?:\.[\w-]+)?|\.(?:[\w-]*select[\w-]*))$/.test(s.trim()));
    if (stylesSelect) {
      const setsAppearanceNone = rule.decls.some(
        (d) => (d.prop === "appearance" || d.prop === "-webkit-appearance") && d.value === "none",
      );
      if (setsAppearanceNone) hasCustomSelectAppearance = true;
    }

    for (const d of rule.decls) {
      if (/@ui-lint-ignore/.test(d.rawLine)) continue;

      if (isTokensFile && isRoot) {
        if (d.prop.startsWith("--")) foundTokens.set(d.prop, d.value);
        if (d.prop === "font-size" && d.value === "var(--font-size-body)") rootHasBodyFont = true;
        if (d.prop === "font-weight" && d.value === "400") rootHasWeight400 = true;
        if (d.prop === "font-synthesis" && d.value === "none") rootHasNoSynth = true;
      }

      // 5b. Chromium-safe scrollbar-width guard (allow forced-colors media reset)
      if (isScrollbarFile && (d.prop === "scrollbar-width" || d.prop === "scrollbar-color") && !rule.inNoWebkitSupport && !rule.specialMedia) {
        report(
          "scrollbars",
          file,
          d.line,
          `${d.prop} 必须包在 @supports not selector(::-webkit-scrollbar) 内，否则新版 Chromium 会覆盖 10px 自定义滚动条`,
        );
      }

      // 5c. Ban scrollbar-gutter: stable & hardcoded calc(var(--space-4) - Npx) sidebar hacks
      if (d.prop === "scrollbar-gutter" && /\bstable\b/i.test(d.value)) {
        report(
          "scrollbars",
          file,
          d.line,
          `${rule.selector} 禁止使用 scrollbar-gutter: stable，请用 container-type: inline-size + 100cqi 跨平台对称公式`,
        );
      }
      if (/^padding(?:-right|-inline-end)?$/.test(d.prop) && /calc\(\s*var\(--space-4\)\s*-\s*\d+px\s*\)/.test(d.value)) {
        report(
          "scrollbars",
          file,
          d.line,
          `${rule.selector} 禁止硬编码滚动条宽度扣减（${d.value}，在 macOS 叠层滚动条下会歪边并压住控件），请用 max(var(--space-1), var(--space-4) + 100% - 100cqi)`,
        );
      }

      // 8. Anti !important
      if (/!important\b/i.test(d.value) && !rule.specialMedia) {
        report("hygiene", file, d.line, `${rule.selector} 禁止使用 !important（${d.prop}: ${d.value}）`);
      }

      // 1. Colors
      const hexMatches = d.value.match(/#[\da-f]{3,8}\b/gi) || [];
      for (const hex of hexMatches) {
        if (isPurpleHex(hex)) {
          report("colors", file, d.line, `${rule.selector} 禁用紫色系色值 ${hex}`);
        }
      }
      if (!isTokenBlock && !d.prop.startsWith("--")) {
        const isPaintProp = /^(?:[\w-]*color|background(?:-color|-image)?|border(?:-(?:top|right|bottom|left|inline|block|start|end))*|outline|box-shadow|fill|stroke)$/.test(d.prop);
        if (isPaintProp && !/^url\(["']?data:image\/svg\+xml/i.test(d.value)) {
          const literal = d.value.match(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/i);
          if (literal) {
            report("colors", file, d.line, `${rule.selector} 禁止在 tokens.css 外写裸色值 ${literal[0]}，请使用语义颜色变量 var(--...)`);
          }
        }
      }

      // 2. Typography
      if (d.prop === "font-size") {
        if (!/^var\(--font-size-(?:micro|body|section|panel|dialog|glyph)\)$|^inherit$/i.test(d.value)) {
          report("typography", file, d.line, `${rule.selector} 字号必须使用 6 档固定常量之一（收到: ${d.value}）`);
        }
      }
      if (d.prop === "font" && d.value !== "inherit") {
        if (/\d+(?:px|rem|em|pt)\b/i.test(d.value)) {
          report("typography", file, d.line, `${rule.selector} 禁止使用带裸字号的 font 简写（收到: ${d.value}）`);
        }
      }
      if (d.prop === "font-weight") {
        if (!/^(?:400|normal|inherit)$/i.test(d.value)) {
          report("typography", file, d.line, `${rule.selector} 全界面常规文本禁止加粗，统一使用 400（收到: ${d.value}）`);
        }
      }

      // 3. Spacing
      if (/^(?:grid-)?(?:row-|column-)?gap$/.test(d.prop)) {
        const parts = d.value.split(/\s+/);
        const bad = parts.some(
          (p) => !/^(?:0|0px|var\(--space-[1-4]\)|var\(--workbench-gap\))$/.test(p),
        );
        if (bad) {
          report("spacing", file, d.line, `${rule.selector} ${d.prop} 必须使用 --space-1..4 或 --workbench-gap（收到: ${d.value}）`);
        }
      }
      if (/^margin(?:-top|-bottom)?$/.test(d.prop)) {
        const isParagraph = rule.selector.split(",").some((s) => /(?:^|[\s>+~])p(?![\w-])/.test(s.trim()));
        if (isParagraph && d.value !== "0" && d.value !== "0px") {
          report("spacing", file, d.line, `${rule.selector} 段落外边距应归零并交由父容器 gap 控制（收到: ${d.value}）`);
        }
      }

      // 4. Radii & Anti-Bubble
      if (/^border(?:-(?:top|bottom)-(?:left|right)|-(?:start|end)-(?:start|end))?-radius$/.test(d.prop)) {
        if (/(?:999|9999)px\b/.test(d.value)) {
          const isSwitch = /\.switch\b|\.toggle\b/i.test(rule.selector);
          if (!isSwitch) {
            report("radii", file, d.line, `${rule.selector} 禁止使用大圆角胶囊气泡（${d.value}），交互控件统一 var(--radius-sm) 4px`);
          }
        }
        if (!isTokenBlock) {
          const parts = d.value.split(/\s+/);
          const bad = parts.some(
            (p) => !/^(?:0|0px|50%|var\(--radius-(?:none|sm|lg|card|modal|switch)\))$/.test(p),
          );
          if (bad) {
            report("radii", file, d.line, `${rule.selector} 圆角须使用语义圆角常量 var(--radius-*)、0 或 50%（收到: ${d.value}）`);
          }
        }
      }
    }
  }
}

for (const file of scriptFiles) {
  const base = path.basename(file);
  if (exemptFiles.has(base)) continue;
  const raw = fs.readFileSync(file, "utf8");
  if (/<select\b/.test(raw)) hasSelectElementInTsx = true;
  if (/import\s+["'][^"']*scrollbars\.css["']/i.test(raw)) {
    scrollbarsImported = true;
  }
  const lines = raw.split(/\r?\n/);
  lines.forEach((l, idx) => {
    if (/@ui-lint-ignore/.test(l)) return;
    const isSvgLine = /<(?:svg|path|circle|rect|line|polyline|polygon|text|tspan|g)\b/i.test(l);
    const hexes = l.match(/#[\da-f]{3,8}\b/gi) || [];
    for (const hex of hexes) {
      if (isPurpleHex(hex)) {
        report("colors", file, idx + 1, `TSX 中禁止使用紫色系色值 ${hex}`);
      }
    }
    if (!isSvgLine && /style=\{\{/.test(l)) {
      if (/\b(?:fontSize|fontWeight)\s*:/.test(l)) {
        report("typography", file, idx + 1, "非 SVG 元素禁止内联设置 fontSize / fontWeight，请使用 CSS 固定字号常量");
      }
      if (/\bborderRadius\s*:/.test(l)) {
        report("radii", file, idx + 1, "禁止内联设置 borderRadius，请使用共享样式类");
      }
      if (/\b(?:color|background|backgroundColor|borderColor)\s*:\s*["'](?:#|rgb|hsl)/i.test(l)) {
        report("colors", file, idx + 1, "禁止内联写死颜色字面量，请使用 CSS 语义变量");
      }
    }
  });
}

if (!tokensFile) {
  errors.push("[tokens] 未找到 tokens.css（或主样式令牌文件）");
} else {
  for (const [k, v] of Object.entries(REQUIRED_FONT_TOKENS)) {
    if (foundTokens.get(k) !== v) {
      report("typography", tokensFile, 1, `:root 缺少或篡改固定字号常量 ${k}: ${v}（当前: ${foundTokens.get(k) || "未定义"}）`);
    }
  }
  for (const [k, v] of Object.entries(REQUIRED_SPACE_TOKENS)) {
    if (foundTokens.get(k) !== v) {
      report("spacing", tokensFile, 1, `:root 缺少或篡改间距常量 ${k}: ${v}（当前: ${foundTokens.get(k) || "未定义"}）`);
    }
  }
  for (const [k, v] of Object.entries(REQUIRED_RADIUS_TOKENS)) {
    if (foundTokens.get(k) !== v) {
      report("radii", tokensFile, 1, `:root 缺少或篡改圆角常量 ${k}: ${v}（当前: ${foundTokens.get(k) || "未定义"}）`);
    }
  }
  if (!rootHasBodyFont) report("typography", tokensFile, 1, ":root 必须声明 font-size: var(--font-size-body)");
  if (!rootHasWeight400) report("typography", tokensFile, 1, ":root 必须声明 font-weight: 400");
  if (!rootHasNoSynth) report("typography", tokensFile, 1, ":root 必须声明 font-synthesis: none");
}

if (scrollbarFiles.length !== 1) {
  errors.push(`[scrollbars] 必须存在且仅存在一份 scrollbars.css（当前找到 ${scrollbarFiles.length} 份）`);
} else if (!scrollbarsImported) {
  errors.push("[scrollbars] scrollbars.css 未被主样式或入口文件引入");
}

if (hasSelectElementInTsx && !hasCustomSelectAppearance) {
  errors.push("[select] 检测到 <select> 控件但缺少 appearance: none 与自定义对称下拉箭头样式（参考 workbench-shell.css select.ui-select）");
}

if (errors.length > 0) {
  console.error(`UI 门禁检查失败（共 ${errors.length} 项问题）：\n`);
  for (const err of errors.slice(0, 80)) console.error("  " + err);
  if (errors.length > 80) console.error(`  ... 其余 ${errors.length - 80} 项已省略`);
  process.exit(1);
}

console.log(`UI 门禁检查全部通过（扫描 ${cssFiles.length} 个 CSS、${scriptFiles.length} 个 TS/TSX 文件，0 报错）。`);
