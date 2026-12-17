#!/usr/bin/env node
/**
 * Live UI Physics Probe CLI (zero external npm dependencies, pure Node ESM).
 * Drives Orca's embedded browser via `execFileSync` (immune to PowerShell quoting issues),
 * measures typography, surfaces (OKLCH ΔL & alpha-composited WCAG 2.1 border contrast),
 * restraint, and diagnostic gestalt/entropy metrics, and optionally emits an async
 * Human-in-the-Loop review bundle (`metrics.json` + PNG screenshots + `REVIEW.md`).
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const DEFAULT_WIN_ORCA = "C:\\Users\\erend\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe";
const PROBE_VERSION = "1.0";
const SCHEMA_VERSION = "dsv-physics-benchmark-v1";

function printHelp() {
  console.log(`Usage: node scripts/probe-physics.mjs [options]

Measure live UI physics (typography, surfaces, restraint, gestalt, entropy) via Orca browser.

Options:
  --urls <u1,u2,...>     Comma-separated list of URLs to probe
  --file <path>          Text file with one URL per line (# comments ignored)
  --page <browserPageId> Stable Orca browser page ID (auto-selects active tab if omitted)
  --viewport <WxH>       Target viewport dimensions (default: 1440x900)
  --wait <ms>            Settle wait after navigation in ms (default: 2500)
  --out <jsonPath>       Write measurement JSON to this path
  --screenshots <dir>    Directory to save PNG screenshots per URL
  --review <dir>         Generate async review bundle (metrics.json, shots/*.png, REVIEW.md)
  -h, --help             Show this help message

Examples:
  node scripts/probe-physics.mjs --urls https://linear.app/,https://stripe.com/ --out docs/private/physics/benchmarks/wave.json
  node scripts/probe-physics.mjs --urls "http://localhost:5174/?sys=carbon-technical&tab=preview" --review docs/private/physics/reviews/local-01
`);
}

function parseArgs(argv) {
  const opts = {
    urls: [],
    file: null,
    page: null,
    viewport: { width: 1440, height: 900 },
    waitMs: 2500,
    out: null,
    screenshots: null,
    review: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      return opts;
    }
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    if (arg === "--urls") {
      const raw = next();
      for (const u of raw.split(",").map((s) => s.trim()).filter(Boolean)) opts.urls.push(u);
    } else if (arg === "--file") {
      opts.file = next();
    } else if (arg === "--page") {
      opts.page = next();
    } else if (arg === "--viewport") {
      const m = next().match(/^(\d+)x(\d+)$/i);
      if (!m) throw new Error("Invalid --viewport format; expected WxH (e.g. 1440x900)");
      opts.viewport = { width: Number(m[1]), height: Number(m[2]) };
    } else if (arg === "--wait") {
      const n = Number(next());
      if (!Number.isFinite(n) || n < 0) throw new Error("Invalid --wait value");
      opts.waitMs = n;
    } else if (arg === "--out") {
      opts.out = next();
    } else if (arg === "--screenshots") {
      opts.screenshots = next();
    } else if (arg === "--review") {
      opts.review = next();
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (opts.file) {
    const lines = readFileSync(resolve(opts.file), "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      opts.urls.push(trimmed);
    }
  }

  return opts;
}

function resolveOrcaBin() {
  if (process.env.ORCA_BIN) return process.env.ORCA_BIN;
  if (process.env.ORCA_CLI_COMMAND) return process.env.ORCA_CLI_COMMAND;
  if (process.platform === "win32" && existsSync(DEFAULT_WIN_ORCA)) return DEFAULT_WIN_ORCA;
  return "orca";
}

function runOrca(bin, args) {
  const stdout = execFileSync(bin, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

function unwrapOrcaResult(payload) {
  if (payload && typeof payload === "object") {
    if ("result" in payload) return payload.result;
    if ("data" in payload) return payload.data;
  }
  return payload;
}

function selectBrowserPage(bin, explicitPage) {
  if (explicitPage) return explicitPage;
  const raw = runOrca(bin, ["tab", "list", "--json"]);
  const unwrapped = unwrapOrcaResult(raw);
  const tabs = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(unwrapped?.tabs)
      ? unwrapped.tabs
      : [];
  if (!tabs.length) {
    throw new Error("No open Orca browser tabs found. Open a tab or pass --page <browserPageId>.");
  }
  const active = tabs.find((t) => t.active || t.isActive || t.focused) ?? tabs[0];
  const pageId = active.browserPageId ?? active.pageId ?? active.id;
  if (!pageId) throw new Error("Could not determine browserPageId from `orca tab list --json`.");
  return String(pageId);
}

function slugFromUrl(url, index) {
  try {
    const u = new URL(url);
    const sys = u.searchParams.get("sys");
    const base = sys
      ? `${u.hostname}-${sys}`
      : `${u.hostname}${u.pathname === "/" ? "" : u.pathname}`;
    const clean = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    return `${String(index + 1).padStart(2, "0")}-${clean || "site"}`;
  } catch {
    return `${String(index + 1).padStart(2, "0")}-site`;
  }
}

function saveScreenshot(bin, pageId, outPath) {
  mkdirSync(dirname(outPath), { recursive: true });
  const raw = runOrca(bin, ["screenshot", "--page", pageId, "--format", "png", "--json"]);
  const res = unwrapOrcaResult(raw);

  const b64 =
    typeof res === "string"
      ? res
      : res?.base64 ?? res?.data ?? res?.image ?? res?.screenshot ?? null;
  if (typeof b64 === "string" && b64.length > 64) {
    const cleaned = b64.replace(/^data:image\/\w+;base64,/, "");
    writeFileSync(outPath, Buffer.from(cleaned, "base64"));
    return outPath;
  }

  const srcPath = res?.path ?? res?.filePath ?? res?.file ?? null;
  if (typeof srcPath === "string" && existsSync(srcPath)) {
    writeFileSync(outPath, readFileSync(srcPath));
    return outPath;
  }

  return null;
}

/**
 * Self-contained browser evaluation script.
 * Measures: bot/CAPTCHA gate detection, typography, surfaces (OKLCH ΔL & WCAG 2.1 alpha-blended
 * border contrast, shadow taxonomy), restraint (box depth, chromatic UI %, hue bins, clipped chrome),
 * and diagnostic gestalt/entropy metrics.
 */
const BROWSER_PROBE_EXPRESSION = `(() => {
  const round = (n, d = 3) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);
  const median = (arr) => {
    const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const quantile = (arr, q) => {
    const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
    if (!a.length) return null;
    const idx = (a.length - 1) * q;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return a[lo] + (a[hi] - a[lo]) * (idx - lo);
  };

  // 1. Bot / CAPTCHA / Turnstile gate detection (never bypass)
  const title = document.title || "";
  const bodySample = (document.body?.innerText || "").slice(0, 1500);
  const gateRe = /just a moment|verify you are human|attention required|captcha|turnstile/i;
  if (gateRe.test(title) || (bodySample.length < 600 && gateRe.test(bodySample))) {
    return { blocked: true, url: location.href, title };
  }

  // Color helpers (sRGB -> OKLCH & WCAG 2.1 relative luminance + alpha compositing)
  const parseRgba = (str) => {
    if (!str || str === "transparent" || str === "none") return null;
    const m = str.match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[,\\s/]+([\\d.]+))?\\s*\\)/i);
    if (!m) return null;
    return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, m[4] === undefined ? 1 : Number(m[4])];
  };
  const compositeOver = (fg, bg) => {
    const a = fg[3];
    return [
      fg[0] * a + bg[0] * (1 - a),
      fg[1] * a + bg[1] * (1 - a),
      fg[2] * a + bg[2] * (1 - a),
      1,
    ];
  };
  const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const relLum = (rgb) => 0.2126 * srgbToLin(rgb[0]) + 0.7152 * srgbToLin(rgb[1]) + 0.0722 * srgbToLin(rgb[2]);
  const contrast = (c1, c2) => {
    const l1 = relLum(c1);
    const l2 = relLum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const rgbToOklch = (rgb) => {
    const r = srgbToLin(rgb[0]), g = srgbToLin(rgb[1]), b = srgbToLin(rgb[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const bv = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    const C = Math.hypot(a, bv);
    let H = (Math.atan2(bv, a) * 180) / Math.PI;
    if (H < 0) H += 360;
    return { L: round(L, 3), C: round(C, 3), H: C < 1e-4 ? 0 : round(H, 1) };
  };

  const firstFont = (ff) => (ff || "").split(",")[0].replace(/^["']|["']$/g, "").trim();
  const isVisible = (el) => {
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const effectiveBg = (el, fallback) => {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const c = parseRgba(getComputedStyle(cur).backgroundColor);
      if (c && c[3] > 0.01) return c[3] < 0.99 ? compositeOver(c, fallback) : c;
      cur = cur.parentElement;
    }
    return fallback;
  };

  const htmlBg = parseRgba(getComputedStyle(document.documentElement).backgroundColor);
  const bodyBg = parseRgba(getComputedStyle(document.body).backgroundColor);
  const canvasRgba = (bodyBg && bodyBg[3] > 0.01)
    ? bodyBg
    : (htmlBg && htmlBg[3] > 0.01)
      ? htmlBg
      : [1, 1, 1, 1];
  const canvasOklch = rgbToOklch(canvasRgba);
  const mode = canvasOklch.L < 0.5 ? "dark" : "light";

  // 2. Typography
  const bodyCs = getComputedStyle(document.body);
  const bodyFs = parseFloat(bodyCs.fontSize) || 16;
  const bodyLhPx = parseFloat(bodyCs.lineHeight);
  const readHeading = (el) => {
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    const lhPx = parseFloat(cs.lineHeight);
    const lsPx = parseFloat(cs.letterSpacing);
    const r = el.getBoundingClientRect();
    return {
      font: firstFont(cs.fontFamily),
      fs: round(fs, 1),
      fw: String(cs.fontWeight),
      lh: Number.isFinite(lhPx) && fs > 0 ? round(lhPx / fs, 3) : null,
      lsEm: Number.isFinite(lsPx) && fs > 0 ? round(lsPx / fs, 4) : 0,
      w: Math.round(r.width),
      chEst: fs > 0 ? Math.round(r.width / (fs * 0.52)) : null,
    };
  };

  const h1Els = [...document.querySelectorAll("h1")].filter(isVisible);
  const h2Els = [...document.querySelectorAll("h2")].filter(isVisible).slice(0, 5);
  const pEls = [...document.querySelectorAll("p")].filter((el) => isVisible(el) && (el.innerText || "").trim().length >= 20);
  const btnEls = [...document.querySelectorAll("button, a[role='button'], [role='button']")].filter(isVisible);

  const pFs = [], pLh = [], pCh = [];
  for (const p of pEls.slice(0, 80)) {
    const cs = getComputedStyle(p);
    const fs = parseFloat(cs.fontSize);
    const lhPx = parseFloat(cs.lineHeight);
    const r = p.getBoundingClientRect();
    if (Number.isFinite(fs) && fs > 0) {
      pFs.push(fs);
      if (Number.isFinite(lhPx)) pLh.push(lhPx / fs);
      if (r.width > 0) pCh.push(r.width / (fs * 0.52));
    }
  }
  const btnFs = btnEls.slice(0, 80).map((b) => parseFloat(getComputedStyle(b).fontSize)).filter(Number.isFinite);

  const typography = {
    body: {
      font: firstFont(bodyCs.fontFamily),
      fs: round(bodyFs, 1),
      lh: Number.isFinite(bodyLhPx) ? round(bodyLhPx / bodyFs, 3) : null,
    },
    h1: h1Els.length ? readHeading(h1Els[0]) : null,
    h2: h2Els.map(readHeading),
    pMedianFs: round(median(pFs), 1),
    pMedianLh: round(median(pLh), 3),
    pMedianCh: round(median(pCh), 1),
    btnMedianFs: round(median(btnFs), 1),
  };

  // 3. Surfaces, Restraint, Gestalt, Entropy
  const allEls = [...document.querySelectorAll("body *")].filter(isVisible).slice(0, 800);
  const deltaLs = [];
  const borderContrasts = [];
  let translucentBorders = 0, opaqueBorders = 0;
  let insetShadows = 0, diffuseShadows = 0, hardShadows = 0, blurBackdrops = 0;

  const boxDepths = [];
  const hueBinsSet = new Set();
  let chromaticArea = 0;
  const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
  let clippedChromeCount = 0;
  const clippedSample = [];

  const paddings = new Set(), gaps = new Set(), radii = new Set();
  const controlHeights = [];
  const gestaltRatios = [];
  let gestaltPass = 0, gestaltFail = 0;

  const isBoxEl = (el, cs) => {
    const bg = parseRgba(cs.backgroundColor);
    const bw = parseFloat(cs.borderTopWidth) || 0;
    const bc = parseRgba(cs.borderTopColor);
    const hasBg = bg && bg[3] > 0.05 && Math.abs(rgbToOklch(compositeOver(bg, canvasRgba)).L - canvasOklch.L) > 0.015;
    const hasBorder = bw > 0 && cs.borderTopStyle !== "none" && bc && bc[3] > 0.02;
    return Boolean(hasBg || hasBorder);
  };

  for (const el of allEls) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const bg = parseRgba(cs.backgroundColor);
    const parentBg = effectiveBg(el.parentElement, canvasRgba);

    // Surface ΔL & chromatic UI area
    if (bg && bg[3] > 0.05) {
      const comp = bg[3] < 0.99 ? compositeOver(bg, parentBg) : bg;
      const ok = rgbToOklch(comp);
      const dL = Math.abs(ok.L - canvasOklch.L);
      if (dL > 0.008) deltaLs.push(dL);
      if (ok.C > 0.06 && r.width < window.innerWidth * 0.95) {
        chromaticArea += Math.min(r.width * r.height, viewportArea);
        hueBinsSet.add(Math.floor(ok.H / 30));
      }
    }

    // Borders (alpha-composited contrast)
    const bw = parseFloat(cs.borderTopWidth) || 0;
    if (bw > 0 && cs.borderTopStyle !== "none") {
      const bc = parseRgba(cs.borderTopColor);
      if (bc && bc[3] > 0.01) {
        if (bc[3] < 0.99) translucentBorders++;
        else opaqueBorders++;
        const compBorder = bc[3] < 0.99 ? compositeOver(bc, parentBg) : bc;
        borderContrasts.push(contrast(compBorder, parentBg));
      }
    }

    // Shadows & backdrops
    const bs = cs.boxShadow;
    if (bs && bs !== "none") {
      const layers = bs.split(/,(?![^(]*\\))/);
      for (const layer of layers) {
        if (/\\binset\\b/i.test(layer)) {
          insetShadows++;
        } else {
          const px = layer.match(/-?\\d+(?:\\.\\d+)?px/g) || [];
          const blur = px.length >= 3 ? parseFloat(px[2]) : 0;
          if (blur >= 8) diffuseShadows++;
          else hardShadows++;
        }
      }
    }
    const bf = cs.backdropFilter || cs.webkitBackdropFilter || "";
    if (/blur\\(/i.test(bf)) blurBackdrops++;

    // Box depth
    if (isBoxEl(el, cs) && r.width >= 48 && r.height >= 24) {
      let depth = 1;
      let p = el.parentElement;
      while (p && p !== document.body) {
        if (isBoxEl(p, getComputedStyle(p))) depth++;
        p = p.parentElement;
      }
      boxDepths.push(depth);
    }

    // Clipped static chrome (buttons, nav links, badges, headings)
    if (el.matches("button, a, h1, h2, h3, label, [role='tab'], [role='button']")) {
      const ovx = cs.overflowX;
      if ((ovx === "hidden" || ovx === "clip") && el.scrollWidth - el.clientWidth > 2) {
        clippedChromeCount++;
        if (clippedSample.length < 5) {
          clippedSample.push((el.innerText || "").trim().slice(0, 40));
        }
      }
    }

    // Entropy (diagnostic)
    const pad = Math.round(parseFloat(cs.paddingTop) || 0);
    if (pad > 0) paddings.add(pad);
    const gap = Math.round(parseFloat(cs.rowGap) || parseFloat(cs.gap) || 0);
    if (gap > 0) gaps.add(gap);
    const rad = Math.round(parseFloat(cs.borderTopLeftRadius) || 0);
    if (rad > 0 && rad < 999) radii.add(rad);
    if (el.matches("button, input, select, [role='button']") && r.height >= 16 && r.height <= 64) {
      controlHeights.push(Math.round(r.height));
    }

    // Gestalt outer/inner gap (diagnostic)
    if ((cs.display === "flex" || cs.display === "grid") && gap > 0 && el.parentElement) {
      const pcs = getComputedStyle(el.parentElement);
      const pGap = Math.round(parseFloat(pcs.rowGap) || parseFloat(pcs.gap) || 0);
      if ((pcs.display === "flex" || pcs.display === "grid") && pGap > 0) {
        const ratio = pGap / gap;
        gestaltRatios.push(ratio);
        if (pGap > gap) gestaltPass++;
        else gestaltFail++;
      }
    }
  }

  return {
    blocked: false,
    url: location.href,
    title,
    mode,
    canvasOklch,
    typography,
    surfaces: {
      deltaL_median: round(median(deltaLs), 3),
      deltaL_p25: round(quantile(deltaLs, 0.25), 3),
      deltaL_p75: round(quantile(deltaLs, 0.75), 3),
      translucentBorders,
      opaqueBorders,
      borderContrast_median: round(median(borderContrasts), 3),
      borderContrast_p75: round(quantile(borderContrasts, 0.75), 3),
      insetShadows,
      diffuseShadows,
      hardShadows,
      blurBackdrops,
    },
    gestalt: {
      pairs: gestaltRatios.length,
      outerOverInner_median: round(median(gestaltRatios), 3),
      passPct: gestaltRatios.length ? Math.round((gestaltPass / gestaltRatios.length) * 100) : null,
      failCount: gestaltFail,
    },
    entropy: {
      uniquePaddings: paddings.size,
      uniqueGaps: gaps.size,
      uniqueRadii: radii.size,
      radiiSample: [...radii].sort((a, b) => a - b).slice(0, 12),
      controlHeightMedian: round(median(controlHeights), 1),
    },
    restraint: {
      maxBoxDepth: boxDepths.length ? Math.max(...boxDepths) : 0,
      medianBoxDepth: round(median(boxDepths), 1) ?? 0,
      chromaticUiPct: round((chromaticArea / viewportArea) * 100, 1),
      hueBins: hueBinsSet.size,
      clippedChromeCount,
      clippedSample,
    },
  };
})()`;

function evaluateEnvelope(site) {
  if (site.blocked) {
    return {
      display: "BLOCKED",
      border: "BLOCKED",
      diffuseLight: "BLOCKED",
      chroma: "BLOCKED",
      clipped: "BLOCKED",
      boxDepth: "BLOCKED",
    };
  }

  const h1 = Array.isArray(site.typography?.h1) ? site.typography.h1[0] : site.typography?.h1;
  const h2 = Array.isArray(site.typography?.h2) ? site.typography.h2[0] : null;
  const disp = h1 || h2;
  const fw = disp ? Number(disp.fw) : null;
  const lh = disp?.lh ?? null;
  // Hard Gate (Universal): display line-height must be tighter than body (lh <= 1.25).
  // Weight (fw) is shown for profile context only; bold 700 is a valid brand/category choice.
  const display =
    disp == null
      ? "DIAGNOSTIC (none)"
      : lh === null || lh <= 1.25
        ? `PASS (lh=${lh ?? "-"}, fw=${fw ?? "-"})`
        : `FAIL (lh=${lh} > 1.25, fw=${fw ?? "-"})`;

  const bc = site.surfaces?.borderContrast_median;
  const border =
    bc == null
      ? "DIAGNOSTIC (none)"
      : bc >= 1.15 && bc <= 1.32
        ? `PASS (${bc}:1)`
        : `OUTLIER (${bc}:1)`;

  const diff = site.surfaces?.diffuseShadows ?? 0;
  const diffuseLight =
    site.mode === "light"
      ? diff === 0
        ? "PASS (0)"
        : `OUTLIER (${diff})`
      : `DIAGNOSTIC (dark: ${diff})`;

  const cpct = site.restraint?.chromaticUiPct ?? 0;
  const hbins = site.restraint?.hueBins ?? 0;
  const chroma =
    cpct <= 2 || hbins <= 1
      ? `PASS (${cpct}%, ${hbins} hue)`
      : `OUTLIER (${cpct}%, ${hbins} hues)`;

  const clip = site.restraint?.clippedChromeCount ?? 0;
  const clipped = clip === 0 ? "PASS (0)" : `FAIL (${clip})`;

  const depth = site.restraint?.medianBoxDepth ?? 0;
  const boxDepth = depth <= 2 ? `PASS (${depth})` : `OUTLIER (${depth})`;

  return { display, border, diffuseLight, chroma, clipped, boxDepth };
}

function buildReviewMarkdown(report, reviewDir, shotPaths) {
  const lines = [
    `# Physics Probe Review`,
    ``,
    `- **Measured at:** \`${report.measuredAt}\``,
    `- **Viewport:** \`${report.viewport.width}×${report.viewport.height}\``,
    `- **Probe version:** \`${report.probeVersion}\``,
    `- **Raw metrics:** [\`metrics.json\`](./metrics.json)`,
    ``,
    `## Signal Evaluation (Hard Gate vs Profil Zarfı vs Diagnostic)`,
    ``,
    `| Target | Mode | [Hard Gate] Display Leading (lh≤1.25) | [Hard Gate] Clipped (=0) | [Profil Zarfı] Border (1.15–1.32) | [Profil Zarfı] Light Diffuse (=0) | [Profil Zarfı] Chroma (≤2% / ≤1 hue) | [Profil Zarfı] Box Depth (≤2) | [Diagnostic] Gestalt / Entropy |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |`,
  ];

  report.sites.forEach((site, idx) => {
    const ev = evaluateEnvelope(site);
    const label = site.title ? `${site.title} (${site.url})` : site.url;
    const diag = site.blocked
      ? "DIAGNOSTIC (blocked)"
      : `DIAGNOSTIC (g=${site.gestalt?.passPct ?? "-"}%, pad=${site.entropy?.uniquePaddings ?? "-"}, rad=${site.entropy?.uniqueRadii ?? "-"})`;
    lines.push(
      `| ${label.replace(/\|/g, "\\|")} | ${site.mode ?? "-"} | ${ev.display} | ${ev.clipped} | ${ev.border} | ${ev.diffuseLight} | ${ev.chroma} | ${ev.boxDepth} | ${diag} |`,
    );
    if (shotPaths[idx]) {
      const rel = relative(reviewDir, shotPaths[idx]).replace(/\\/g, "/");
      lines.push(`| ↳ Screenshot | \`${rel}\` | | | | | | | |`);
    }
  });

  lines.push(
    ``,
    `## Screenshots`,
    ``,
    ...shotPaths.map((p, idx) =>
      p
        ? `- **${report.sites[idx].url}**: \`${relative(reviewDir, p).replace(/\\/g, "/")}\``
        : `- **${report.sites[idx].url}**: _(no screenshot captured)_`,
    ),
    ``,
    `## Human Feedback`,
    ``,
    `<!-- Asenkron inceleme notlarınızı buraya yazın (örn. "border hâlâ belirgin", "serif 300 çok ince kaldı"). -->`,
    ``,
  );

  return lines.join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  if (!opts.urls.length) {
    console.error("Error: provide at least one URL via --urls or --file. Use --help for usage.");
    process.exit(1);
  }

  const bin = resolveOrcaBin();
  const pageId = selectBrowserPage(bin, opts.page);

  // Best-effort viewport sizing via Orca CLI (non-fatal if unsupported in current host)
  try {
    runOrca(bin, [
      "viewport",
      "--page",
      pageId,
      "--width",
      String(opts.viewport.width),
      "--height",
      String(opts.viewport.height),
      "--json",
    ]);
  } catch {
    // Keep going with the browser's current viewport.
  }

  const reviewDir = opts.review ? resolve(opts.review) : null;
  const shotsDir = opts.screenshots
    ? resolve(opts.screenshots)
    : reviewDir
      ? join(reviewDir, "shots")
      : null;

  const sites = [];
  const shotPaths = [];

  for (let i = 0; i < opts.urls.length; i++) {
    const url = opts.urls[i];
    process.stderr.write(`[probe ${i + 1}/${opts.urls.length}] ${url}\n`);
    runOrca(bin, ["goto", "--page", pageId, "--url", url, "--json"]);
    runOrca(bin, ["wait", "--page", pageId, "--timeout", String(opts.waitMs), "--json"]);

    const evalRaw = runOrca(bin, [
      "eval",
      "--page",
      pageId,
      "--expression",
      BROWSER_PROBE_EXPRESSION,
      "--json",
    ]);
    const evaluated = unwrapOrcaResult(evalRaw);
    let result =
      evaluated && typeof evaluated === "object"
        ? (evaluated.result ?? evaluated.value ?? evaluated)
        : evaluated;
    if (typeof result === "string") {
      try {
        result = JSON.parse(result);
      } catch {
        // Leave string as-is if not JSON.
      }
    }

    const record =
      result && typeof result === "object"
        ? result
        : { blocked: false, url, error: "Unexpected eval response", raw: result };
    sites.push(record);

    if (shotsDir && !record.blocked) {
      const pngPath = join(shotsDir, `${slugFromUrl(url, i)}.png`);
      shotPaths.push(saveScreenshot(bin, pageId, pngPath));
    } else {
      shotPaths.push(null);
    }
  }

  const report = {
    schema: SCHEMA_VERSION,
    measuredAt: new Date().toISOString().slice(0, 10),
    viewport: opts.viewport,
    probeVersion: PROBE_VERSION,
    sites,
  };

  const jsonOut = opts.out ? resolve(opts.out) : reviewDir ? join(reviewDir, "metrics.json") : null;
  if (jsonOut) {
    mkdirSync(dirname(jsonOut), { recursive: true });
    writeFileSync(jsonOut, JSON.stringify(report, null, 2) + "\n", "utf8");
    process.stderr.write(`Wrote metrics: ${jsonOut}\n`);
  } else {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  }

  if (reviewDir) {
    mkdirSync(reviewDir, { recursive: true });
    const reviewMdPath = join(reviewDir, "REVIEW.md");
    writeFileSync(reviewMdPath, buildReviewMarkdown(report, reviewDir, shotPaths), "utf8");
    process.stderr.write(`Wrote review: ${reviewMdPath}\n`);
  }
}

try {
  main();
} catch (err) {
  console.error(`probe-physics failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
