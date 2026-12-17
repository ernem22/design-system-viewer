import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import type { DesignSystem } from '../systems/store.ts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSystem } from '../../../src/core/parse.js';
import {
  download,
  SHADCN_BRIDGE_MARKER,
  systemToCss,
  systemToDesignMd,
  systemToDtcgJson,
  systemToShadcnTraitCss,
  systemToTailwindV4,
  systemToThemedCss,
} from './export.ts';

describe('download', () => {
  beforeEach(() => {
    const window = new Window();
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', window.document);
    vi.stubGlobal('Blob', window.Blob);
    vi.stubGlobal('HTMLAnchorElement', window.HTMLAnchorElement);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:mock'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('appends the anchor to the body before clicking and removes it after', () => {
    const appendSpy = vi.spyOn(document.body, 'appendChild');
    const removeSpy = vi.spyOn(document.body, 'removeChild');
    
    // Firefox requires the anchor to be in the DOM to trigger a download.
    let wasInDomDuringClick = false;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      wasInDomDuringClick = document.body.contains(this);
    });

    download('test.txt', 'hello', 'text/plain');

    expect(appendSpy).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(wasInDomDuringClick).toBe(true);
    expect(removeSpy).toHaveBeenCalled();
    
    const anchor = appendSpy.mock.calls[0][0] as HTMLAnchorElement;
    expect(document.body.contains(anchor)).toBe(false);
    expect(anchor.download).toBe('test.txt');
    expect(anchor.href).toBe('blob:mock');
  });
});

// Issue #277: dark mode is retired — the CSS export carries the base (light)
// values only, even when the system stores a `themes.dark` block. A stored
// dark block is never emitted.
const darkSystem = {
  slug: 'wire-dark',
  name: 'Wire dark',
  css: ':root { --color-bg: #ffffff; --color-text: #111111; }',
  groups: [
    {
      id: 'color',
      label: 'Color',
      kind: 'color',
      tokens: [
        { name: '--color-bg', value: '#ffffff' },
        { name: '--color-text', value: '#111111' },
      ],
    },
  ],
  themes: { dark: [{ name: '--color-bg', value: '#0a0a0f' }] },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as unknown as DesignSystem;

describe('systemToCss base values (#277)', () => {
  it('emits :root only, never a [data-theme="dark"] block', () => {
    const css = systemToCss(darkSystem);
    expect(css).toContain(':root {');
    expect(css).toContain('--color-bg: #ffffff;');
    expect(css).not.toContain('[data-theme="dark"]');
    expect(css).not.toContain('--color-bg: #0a0a0f;');
  });

  it('omits the dark block for a system that ships no dark variant', () => {
    const lightOnly = { ...darkSystem, themes: undefined } as unknown as DesignSystem;
    expect(systemToCss(lightOnly)).not.toContain('data-theme');
  });
});

// Issue #125: `source` is additive metadata on the model. The JSON export is
// `JSON.stringify(system)`, so it must ride along unchanged, while the CSS
// export stays CSS and never leaks the field.
describe('source provenance round-trip', () => {
  const source = { kind: 'file', filename: 'wire.css', importedAt: '2026-09-30T00:00:00.000Z' };

  it('survives a JSON export and reparse', () => {
    const withSource = { ...darkSystem, source } as unknown as DesignSystem;
    const back = JSON.parse(JSON.stringify(withSource)) as DesignSystem;
    expect(back.source).toEqual(source);
  });

  it('never leaks into the CSS export', () => {
    const withSource = { ...darkSystem, source } as unknown as DesignSystem;
    const css = systemToCss(withSource);
    expect(css).not.toContain('importedAt');
    expect(css).not.toContain('wire.css');
  });
});

// ---------------------------------------------------------------------------
// M3 multi-format export engine
// ---------------------------------------------------------------------------

const PRESETS = ['botanical-editorial', 'carbon-technical', 'hydrogen-swiss', 'obsidian-glass'];
const loadPreset = (slug: string) =>
  JSON.parse(readFileSync(resolve(process.cwd(), `../systems/${slug}.json`), 'utf8')) as DesignSystem;

const hydrogen = loadPreset('hydrogen-swiss');
const hydrogenRules = {
  ...hydrogen,
  dna: {
    ...hydrogen.dna,
    sector: 'editorial',
    thesis: { metaphor: 'A Swiss poster grid printed on warm stock.' },
    guidelines: ['Set hero headlines on the 12-column grid.'],
    forbid: ['Never use gradient fills.'],
  },
  source: { kind: 'file', filename: 'secret-upload.css', importedAt: '2026-09-30T00:00:00.000Z' },
} as DesignSystem;

const rawCss = `:root {
  --bg-canvas: #fafafa; --bg-surface: #ffffff; --fg-default: #111111; --fg-muted: #555555;
  --accent-solid: #0b5cad; --accent-on-solid: #ffffff; --border-default: #d4d4d4;
  --radius-control: 4px; --font-body: 'Inter', sans-serif; --shadow-surface: 0 1px 2px rgba(0, 0, 0, 0.1);
  --duration-fast: 120ms; --ease-default: ease-out; --space-card: 1.5rem; --brand-glow: oklch(0.7 0.1 200);
}`;
const rawSystem = buildSystem({ name: 'Raw Import', css: rawCss, slug: 'raw-import' }) as unknown as DesignSystem;
const FALLBACK_VAR = /var\(--[\w-]+\s*,/;

describe('systemToTailwindV4', () => {
  it('emits the import, tokens and an @theme inline bridge', () => {
    const css = systemToTailwindV4(hydrogen);
    expect(css).toContain('@import "tailwindcss";');
    expect(css).toContain(':root {');
    expect(css).toContain('@theme inline {');
    for (const line of [
      '--color-canvas: var(--bg-canvas);',
      '--color-fg-inverse-muted: var(--fg-inverse-muted);',
      '--color-accent-fg: var(--accent-on-solid);',
      '--color-danger-fg: var(--danger-on-solid);',
      '--font-sans: var(--font-body);',
      '--radius-control: var(--radius-control);',
      '--shadow-modal: var(--shadow-modal);',
      '--text-display: var(--display-size);',
      '--text-heading: var(--heading-size);',
      '--text-3xl: var(--text-3xl);',
    ])
      expect(css).toContain(line);
  });

  it('toggles the .dark block', () => {
    expect(systemToTailwindV4(hydrogen)).toContain('.dark {');
    expect(systemToTailwindV4(hydrogen, { includeDark: false })).not.toContain('.dark {');
  });

  it('never references a token a raw CSS system lacks', () => {
    const css = systemToTailwindV4(rawSystem);
    expect(css).toContain('--color-canvas: var(--bg-canvas);');
    expect(css).not.toContain('--color-inverse:');
    const theme = css.slice(css.indexOf('@theme inline'));
    for (const m of theme.matchAll(/var\((--[\w-]+)\)/g)) expect(rawCss).toContain(`${m[1]}:`);
    expect(systemToTailwindV4(rawSystem)).toBe(css);
  });
});

describe('systemToShadcnTraitCss', () => {
  const css = systemToShadcnTraitCss(hydrogen);
  const bridge = css.slice(css.indexOf(SHADCN_BRIDGE_MARKER));

  it('bridges the shadcn variables', () => {
    for (const line of [
      '--background: var(--bg-canvas);',
      '--primary: var(--btn-primary-bg);',
      '--destructive: var(--danger-solid);',
      '--radius: var(--radius-surface);',
      '--ring: var(--border-focus);',
    ])
      expect(bridge).toContain(line);
    expect(bridge).toMatch(/\.dark \{\n {2}--background: var\(--bg-canvas\);/);
  });

  it('dresses data-slot components and ships the optical helpers', () => {
    expect(bridge).toContain('[data-slot="card"] {');
    expect(bridge).toContain('box-shadow: var(--card-shadow);');
    expect(bridge).toContain('[data-slot="button"]:active {\n  transform: var(--motion-press-transform);');
    expect(bridge).toContain('[data-slot="input"]');
    expect(bridge).toContain('box-shadow: var(--focus-ring);');
    expect(bridge).toContain('prefers-reduced-motion: reduce');
    expect(bridge).toContain('.dsv-inverse-card {');
    expect(bridge).toContain('color: var(--fg-inverse-muted);');
    expect(bridge).toContain('.dsv-heading-two-tone > span {');
  });

  it('uses no raw primitives, hex literals or var() fallbacks in the bridge', () => {
    expect(bridge).not.toContain('--raw-');
    expect(bridge).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(FALLBACK_VAR);
    expect(systemToShadcnTraitCss(rawSystem)).not.toMatch(FALLBACK_VAR);
  });
});

describe('systemToDesignMd', () => {
  it('documents a DNA system with contract, tables, contrast and rules', () => {
    const md = systemToDesignMd(hydrogenRules);
    expect(md).toMatch(/^# DESIGN\.md — Hydrogen Swiss/);
    expect(md).toContain('`hydrogen-swiss`');
    expect(md).toContain('**Sector:** editorial');
    expect(md).toContain('**metaphor:** A Swiss poster grid');
    expect(md).toContain('Never reference --raw-* primitives');
    expect(md).toContain('### Surface & Inverse');
    expect(md).toContain('| Token | :root | .dark |');
    expect(md).toMatch(/\| `--bg-canvas` \| `#faede8` \| `#0e0806` \|/);
    expect(md).toContain('### Typography');
    expect(md).toContain('`--measure-prose`');
    expect(md).toContain('## Contrast Contract');
    expect(md).toMatch(/\| Body text \| `:root` \| .* \| \d+\.\d\d:1 \| \d+\.\d \(≥ 75\) \| pass \|/);
    expect(md).toMatch(/\| Body text \| `\.dark` \|/);
    expect(md).toContain('## Craft Guidelines\n\n- Set hero headlines on the 12-column grid.');
    expect(md).toContain('## Avoid / Forbid\n\n- Never use gradient fills.');
    expect(systemToDesignMd(hydrogenRules)).toBe(md);
  });

  it('never leaks source provenance', () => {
    const md = systemToDesignMd(hydrogenRules);
    expect(md).not.toContain('secret-upload.css');
    expect(md).not.toContain('importedAt');
  });

  it('documents a raw CSS system without DNA', () => {
    const md = systemToDesignMd(rawSystem);
    expect(md).toContain('# DESIGN.md — Raw Import');
    expect(md).toContain('| Token | :root |');
    expect(md).toContain('`--bg-canvas`');
    expect(md).toContain('### Other Tokens');
    expect(md).toMatch(/\| Body text \| `:root` \|/);
    expect(md).not.toContain('## Craft Guidelines');
    expect(md).not.toContain('## Avoid / Forbid');
    expect(systemToDesignMd(rawSystem)).toBe(md);
  });
});

type Json = Record<string, unknown>;
function leaves(node: Json, path: string[] = [], out: [string, Json][] = []): [string, Json][] {
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith('$') || !v || typeof v !== 'object') continue;
    const child = v as Json;
    if ('$value' in child) out.push([[...path, k].join('.'), child]);
    else leaves(child, [...path, k], out);
  }
  return out;
}
function aliasesIn(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') for (const m of v.matchAll(/^\{([^}]+)\}$/g)) out.push(m[1]);
  else if (Array.isArray(v)) v.forEach((x) => aliasesIn(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => aliasesIn(x, out));
  return out;
}

describe('systemToDtcgJson', () => {
  const text = systemToDtcgJson(hydrogen);
  const doc = JSON.parse(text) as Json;
  const byPath = new Map(leaves(doc));
  const leaf = (p: string) => {
    expect(byPath.has(p), `${p} exists`).toBe(true);
    return byPath.get(p)!;
  };

  it('is valid, described and deterministic', () => {
    expect(doc.$description).toBe('Hydrogen Swiss (hydrogen-swiss)');
    expect(text.endsWith('}\n')).toBe(true);
    expect(systemToDtcgJson(hydrogen)).toBe(text);
  });

  it('types values per DTCG 2025.10', () => {
    expect(leaf('raw-neutral.raw-neutral-1')).toMatchObject({
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0.9804, 0.9294, 0.9098], hex: '#faede8' },
    });
    const scrim = leaf('semantic-surface.bg-scrim').$value as Json;
    expect(scrim.alpha).toBe(0.48);
    expect(scrim.hex).toBeUndefined();
    expect(leaf('semantic-border.border-width')).toEqual({ $type: 'dimension', $value: { value: 1, unit: 'px' } });
    expect(leaf('semantic-geometry.control-h-md').$value).toEqual({ value: 2.375, unit: 'rem' });
    expect(leaf('raw-font.raw-font-sans')).toMatchObject({
      $type: 'fontFamily',
      $value: ['IBM Plex Sans', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
    });
    expect(leaf('semantic-typography.display-weight')).toEqual({ $type: 'fontWeight', $value: 500 });
    expect(leaf('semantic-motion.duration-fast')).toEqual({ $type: 'duration', $value: { value: 80, unit: 'ms' } });
    expect(leaf('semantic-motion.ease-default')).toEqual({ $type: 'cubicBezier', $value: [0.2, 0, 0, 1] });
    expect(leaf('semantic-typography.leading-tight')).toEqual({ $type: 'number', $value: 1.2 });
    expect(leaf('semantic-z.z-modal')).toEqual({ $type: 'number', $value: 1300 });
    expect(leaf('semantic-typography.display-size').$type).toBe('string');
    expect(leaf('semantic-typography.measure-prose')).toEqual({ $type: 'string', $value: '66ch' });
    const shadow = leaf('semantic-elevation.shadow-surface');
    expect(shadow.$type).toBe('shadow');
    expect(shadow.$value).toMatchObject({
      color: '{semantic-border.border-strong}',
      offsetX: { value: 3, unit: 'px' },
      blur: { value: 0, unit: 'px' },
    });
    expect(Array.isArray(leaf('semantic-elevation.focus-ring').$value)).toBe(true);
  });

  it('turns var() into aliases whose targets exist', () => {
    expect(leaf('semantic-surface.bg-canvas')).toEqual(
      expect.objectContaining({ $type: 'color', $value: '{raw-neutral.raw-neutral-1}' }),
    );
    expect(leaf('component-button.btn-font').$type).toBe('fontFamily');
    expect(leaf('semantic-border.border-width-strong').$value).toEqual({ value: 2, unit: 'px' });
    for (const [, l] of byPath) for (const a of [...aliasesIn(l.$value), ...aliasesIn(l.$extensions)])
      expect(byPath.has(a), `alias target ${a}`).toBe(true);
  });

  it('carries dark values as Figma modes, and drops them on request', () => {
    const modes = (leaf('raw-neutral.raw-neutral-1').$extensions as Json)['com.figma.modes'] as Json;
    expect(modes.dark).toMatchObject({ colorSpace: 'srgb', hex: '#0e0806' });
    const light = JSON.parse(systemToDtcgJson(hydrogen, { includeDark: false })) as Json;
    expect(JSON.stringify(light)).not.toContain('com.figma.modes');
  });

  it.each(PRESETS)('%s exports without NaN or undefined', (slug) => {
    const out = systemToDtcgJson(loadPreset(slug));
    const parsed = JSON.parse(out) as Json;
    expect(out).not.toMatch(/NaN|undefined|null/);
    const all = new Map(leaves(parsed));
    expect(all.size).toBeGreaterThan(200);
    for (const [, l] of all) for (const a of [...aliasesIn(l.$value), ...aliasesIn(l.$extensions)])
      expect(all.has(a), `${slug}: alias ${a}`).toBe(true);
  });

  it('handles a raw CSS system without DNA', () => {
    const parsed = JSON.parse(systemToDtcgJson(rawSystem)) as Json;
    const all = leaves(parsed);
    const glow = all.find(([p]) => p.endsWith('.brand-glow'))![1];
    expect(glow).toEqual({ $type: 'string', $value: 'oklch(0.7 0.1 200)' });
    const ease = all.find(([p]) => p.endsWith('.ease-default'))![1];
    expect(ease.$value).toEqual([0, 0, 0.58, 1]);
  });
});

describe('systemToThemedCss', () => {
  it('appends .dark only when asked and keeps systemToCss untouched', () => {
    expect(systemToThemedCss(hydrogen)).toContain('.dark {');
    expect(systemToThemedCss(hydrogen, { includeDark: false })).not.toContain('.dark {');
    expect(systemToCss(hydrogen)).not.toContain('.dark');
  });
});
