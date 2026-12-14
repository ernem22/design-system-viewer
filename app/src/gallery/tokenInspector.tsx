// Preview-tab token inspector chrome — ported from preview/src/ui.jsx's
// TokenChip/TokenDrawer/SwapPicker/ValueEditor/TokenScopeTrigger assembly,
// adapted to this repo's Radix namespace-import style and shared Icon set.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as VisuallyHidden from "@radix-ui/react-visually-hidden";
import { tokensForDemo } from "../lib/tokenUsage.ts";
import {
  ALL_TOKENS,
  clearAll,
  clearSwap,
  clearSwapsIn,
  clearValueEdit,
  demoId,
  getReturnFocus,
  kindOf,
  openScope,
  scopeStyleFor,
  selectScope,
  setSwap,
  setValueEdit,
  useInspector,
} from "../lib/tokenOverrides.ts";
import type { InspectorScope, TokenKind } from "../lib/tokenOverrides.ts";
import { Icon } from "../lib/icons.tsx";
import "./tokenInspector.css";

const isColorValue = (v: string) => /^(#|rgb|hsl|oklch|color\(|color-mix)/i.test(v.trim());
const shortValue = (v: string, max = 34) => (v.length > max ? v.slice(0, max - 1) + "…" : v);
const hexOf = (v: string) => (/^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : "#888888");

function directAliasTarget(val: string): string | null {
  const m = val.trim().match(/^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/);
  return m ? m[1] : null;
}

function resolveChain(name: string, valueOf: (n: string) => string): string {
  let cur = valueOf(name);
  const seen = new Set<string>([name]);
  for (let i = 0; i < 8 && cur; i++) {
    const target = directAliasTarget(cur);
    if (!target || seen.has(target)) break;
    seen.add(target);
    const next = valueOf(target);
    if (!next) break;
    cur = next;
  }
  return cur;
}

function TokenSwatch({ value, small = false }: { value: string; small?: boolean }) {
  if (!value || !isColorValue(value)) return null;
  return (
    <span
      className={small ? "dsv-token-swatch dsv-token-swatch--sm" : "dsv-token-swatch"}
      aria-hidden="true"
    >
      <span className="dsv-token-swatch-fill" style={{ background: value }} />
    </span>
  );
}

const KIND_ORDER: TokenKind[] = ["color", "length", "shadow", "motion", "type", "number", "raw"];
const KIND_LABEL: Record<TokenKind, string> = {
  color: "Colors",
  length: "Lengths & sizes",
  shadow: "Shadows",
  motion: "Motion",
  type: "Type",
  number: "Numbers",
  raw: "Other",
};

/** Inline "use a different token here" search — same kind only, scoped to one demo. */
function SwapPicker({
  name,
  valueOf,
  onPick,
}: {
  name: string;
  valueOf: (name: string) => string;
  onPick: (picked: string) => void;
}) {
  const [q, setQ] = useState("");
  const bareKind = kindOf(name);
  const searchRef = useRef<HTMLInputElement>(null);
  // Focusing the search field on open pops the on-screen keyboard, so only
  // steal focus on devices with a fine pointer — touch users tap in instead.
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      searchRef.current?.focus();
    }
  }, []);
  const candidates = useMemo(() => {
    const query = q.trim().toLowerCase();
    return ALL_TOKENS.filter((t) => t.name !== name && kindOf(t.name) === bareKind).filter(
      (t) => !query || t.name.toLowerCase().includes(query) || t.group.toLowerCase().includes(query),
    );
  }, [q, name, bareKind]);
  const shown = candidates.slice(0, 40);

  return (
    <div className="dsv-token-editor">
      <div className="dsv-token-picker-search">
        <Icon name="search" size={14} />
        <input
          ref={searchRef}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${bareKind} tokens…`}
          aria-label="Search tokens"
        />
      </div>
      <div className="dsv-token-picker-list" role="group" aria-label="Matching tokens">
        {shown.length === 0 && <div className="dsv-token-picker-empty dsv-muted">No matches</div>}
        {shown.map((t) => (
          <button key={t.name} type="button" className="dsv-token-picker-item" onClick={() => onPick(t.name)}>
            <TokenSwatch value={resolveChain(t.name, valueOf)} small />
            <span className="dsv-token-picker-name" title={t.name}>{t.name}</span>
            <span className="dsv-token-picker-group dsv-muted">{t.group}</span>
          </button>
        ))}
        {candidates.length > shown.length && (
          <div className="dsv-token-picker-more dsv-muted">
            +{candidates.length - shown.length} more — keep typing to narrow
          </div>
        )}
      </div>
    </div>
  );
}

/** Inline "change what this token equals" editor — ephemeral Preview override. */
function ValueEditor({
  name,
  value,
  onSetValueEdit,
  returnFocusTo,
}: {
  name: string;
  value: string;
  onSetValueEdit: (name: string, value: string) => void;
  returnFocusTo?: RefObject<HTMLButtonElement | null>;
}) {
  const [draft, setDraft] = useState(value);
  const cancelNextBlur = useRef(false);
  useEffect(() => {
    setDraft(value);
  }, [name, value]);

  const commit = (v: string) => {
    const trimmed = v.trim();
    if (trimmed && trimmed !== value) onSetValueEdit(name, trimmed);
  };

  return (
    <div className="dsv-token-editor dsv-token-value-editor">
      {kindOf(name) === "color" && (
        <input
          type="color"
          className="dsv-token-color-input"
          value={hexOf(value)}
          onChange={(e) => onSetValueEdit(name, e.target.value)}
          aria-label={`${name} color picker`}
        />
      )}
      <input
        type="text"
        className="dsv-token-value-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        spellCheck={false}
        placeholder="CSS value…"
        aria-label={`${name} value`}
        onBlur={() => {
          if (cancelNextBlur.current) {
            cancelNextBlur.current = false;
            return;
          }
          commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelNextBlur.current = true;
            setDraft(value);
            e.currentTarget.blur();
            returnFocusTo?.current?.focus({ preventScroll: true });
          }
        }}
      />
    </div>
  );
}

function TokenRow({
  scopeId,
  name,
  valueOf,
}: {
  scopeId: string;
  name: string;
  valueOf: (token: string) => string;
}) {
  const { swaps, valueEdits } = useInspector();
  const [mode, setMode] = useState<"swap" | "edit" | null>(null);
  const [copied, setCopied] = useState(false);
  const editTriggerRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const swappedTo = swaps[scopeId]?.[name];
  const isValueEdited = name in valueEdits;
  const rawValue = valueOf(swappedTo ?? name);
  const resolved = resolveChain(swappedTo ?? name, valueOf);
  const aliasTarget = directAliasTarget(rawValue);
  const hasSwatch = Boolean(resolved && isColorValue(resolved));
  const modified = swappedTo ? "swap" : isValueEdited ? "edit" : undefined;

  const handleCopy = () => {
    const text = `${name}: ${rawValue || resolved};`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1000);
  };

  return (
    <div className="dsv-token-row" data-modified={modified}>
      <div className="dsv-token-row-main">
        <TokenSwatch value={resolved} />
        <code className="dsv-token-row-name" title={name}>
          {name}
        </code>
        <span className="dsv-token-row-actions">
          <button
            type="button"
            className={mode === "swap" ? "is-active" : ""}
            aria-label="Use another token here"
            title="Swap token in this component"
            onClick={() => setMode(mode === "swap" ? null : "swap")}
          >
            <Icon name="swap" size={13} />
            <VisuallyHidden.Root>Use another token here</VisuallyHidden.Root>
          </button>
          <button
            type="button"
            ref={editTriggerRef}
            className={mode === "edit" ? "is-active" : ""}
            aria-label="Edit value"
            title="Override token value"
            onClick={() => setMode(mode === "edit" ? null : "edit")}
          >
            <Icon name="edit" size={13} />
            <VisuallyHidden.Root>Edit value</VisuallyHidden.Root>
          </button>
          <button
            type="button"
            className={copied ? "is-active" : ""}
            aria-label="Copy token"
            title="Copy token name & value"
            onClick={handleCopy}
          >
            <Icon name={copied ? "check" : "copy"} size={13} />
            <VisuallyHidden.Root>Copy token</VisuallyHidden.Root>
          </button>
        </span>
      </div>

      <div className={`dsv-token-row-sub${hasSwatch ? " dsv-token-row-sub--indent" : ""}`}>
        {swappedTo ? (
          <span className="dsv-token-row-swap">
            <span className="dsv-token-row-resolved" title={resolved}>
              {shortValue(resolved)}
            </span>
            <span className="dsv-token-row-alias" title={`Swapped to ${swappedTo}`}>
              ← {swappedTo}
            </span>
            <button
              type="button"
              className="dsv-token-row-undo"
              title={`Stop using ${swappedTo} here`}
              aria-label={`Stop using ${swappedTo} here`}
              onClick={() => clearSwap(scopeId, name)}
            >
              <Icon name="x" size={10} />
            </button>
          </span>
        ) : (
          <>
            <span className="dsv-token-row-value" title={resolved || rawValue}>
              {shortValue(resolved || rawValue)}
            </span>
            {aliasTarget && (
              <span className="dsv-token-row-alias" title={`Aliases ${aliasTarget}`}>
                ← {aliasTarget}
              </span>
            )}
          </>
        )}
        {isValueEdited && (
          <span
            className="dsv-token-row-edited"
            title={`${name} value overridden — affects every use of this token`}
          >
            edited
            <button
              type="button"
              className="dsv-token-row-undo"
              title={`Revert ${name}'s value`}
              aria-label={`Revert ${name}'s value`}
              onClick={() => clearValueEdit(name)}
            >
              <Icon name="x" size={10} />
            </button>
          </span>
        )}
      </div>

      {mode === "swap" && (
        <SwapPicker
          name={name}
          valueOf={valueOf}
          onPick={(picked) => {
            setSwap(scopeId, name, picked);
            setMode(null);
          }}
        />
      )}
      {mode === "edit" && (
        <ValueEditor
          name={name}
          value={valueOf(name)}
          onSetValueEdit={setValueEdit}
          returnFocusTo={editTriggerRef}
        />
      )}
    </div>
  );
}

function ScopePanelHead({
  title,
  tokens,
  inDialog,
  onClose,
}: {
  title: string;
  tokens: string[];
  inDialog: boolean;
  onClose: () => void;
}) {
  const heading = inDialog ? (
    <div>
      <Dialog.Title asChild>
        <h3>{title}</h3>
      </Dialog.Title>
      <Dialog.Description asChild>
        <p className="dsv-muted">
          {tokens.length} token{tokens.length === 1 ? "" : "s"} used here
        </p>
      </Dialog.Description>
    </div>
  ) : (
    <div>
      <h3>{title}</h3>
      <p className="dsv-muted">
        {tokens.length} token{tokens.length === 1 ? "" : "s"} used here
      </p>
    </div>
  );
  return (
    <div className="dsv-drawer-head">
      {heading}
      {inDialog ? (
        <Dialog.Close asChild>
          <button type="button" className="app-iconbtn" aria-label="Close">
            <Icon name="x" size={16} />
          </button>
        </Dialog.Close>
      ) : (
        <button
          type="button"
          className="app-iconbtn"
          aria-label="Close panel"
          onClick={onClose}
        >
          <Icon name="x" size={16} />
        </button>
      )}
    </div>
  );
}

function ScopePanelBody({
  scopeId,
  tokens,
  valueOf,
}: {
  scopeId: string;
  tokens: string[];
  valueOf: (token: string) => string;
}) {
  const { swaps } = useInspector();
  const [filter, setFilter] = useState("");
  useEffect(() => {
    setFilter("");
  }, [scopeId]);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? tokens.filter((t) => {
          if (t.toLowerCase().includes(q)) return true;
          const v = valueOf(t).toLowerCase();
          return v.includes(q);
        })
      : tokens;
    const byKind = new Map<TokenKind, string[]>();
    for (const t of filtered) {
      const k = kindOf(t);
      const list = byKind.get(k) ?? [];
      list.push(t);
      byKind.set(k, list);
    }
    return KIND_ORDER.filter((k) => byKind.has(k)).map(
      (k) => [k, byKind.get(k) ?? []] as const,
    );
  }, [tokens, filter, valueOf]);
  const swapCount = Object.keys(swaps[scopeId] ?? {}).length;

  return (
    <>
      <div className="dsv-drawer-filter">
        <Icon name="search" size={13} />
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Filter ${tokens.length} tokens…`}
          aria-label="Filter component tokens"
        />
        {filter && (
          <button
            type="button"
            className="dsv-drawer-filter-clear"
            aria-label="Clear filter"
            onClick={() => setFilter("")}
          >
            <Icon name="x" size={12} />
          </button>
        )}
      </div>
      {swapCount > 0 && (
        <button type="button" className="dsv-drawer-reset" onClick={() => clearSwapsIn(scopeId)}>
          Reset {swapCount} swap{swapCount === 1 ? "" : "s"} in this component
        </button>
      )}
      <div className="dsv-drawer-body">
        {groups.length === 0 && (
          <p className="dsv-token-picker-empty">No tokens match “{filter.trim()}”.</p>
        )}
        {groups.map(([kind, names]) => (
          <div key={kind} className="dsv-drawer-group">
            <div className="dsv-drawer-group-label">
              <span>{KIND_LABEL[kind]}</span>
              <span className="dsv-drawer-group-count">· {names.length}</span>
            </div>
            {names.map((name) => (
              <TokenRow key={name} scopeId={scopeId} name={name} valueOf={valueOf} />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function useDockedEscapeToClose(
  inDialog: boolean,
  selected: InspectorScope | null,
  active: boolean,
): void {
  useEffect(() => {
    if (inDialog || !selected || !active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      const returnTo = getReturnFocus();
      selectScope(null);
      if (returnTo?.isConnected) {
        returnTo.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [inDialog, selected, active]);
}

export interface InViewSection {
  id: string;
  title: string;
  tokens: string[];
}

export function ScopePanel({
  valueOf,
  inDialog = false,
  active = true,
  inView,
}: {
  valueOf: (token: string) => string;
  inDialog?: boolean;
  active?: boolean;
  inView?: InViewSection | null;
}) {
  const { selected, swaps, valueEdits } = useInspector();
  useDockedEscapeToClose(inDialog, selected, active);
  const valueEditCount = Object.keys(valueEdits).length;
  if (!selected) {
    const totalSwaps = Object.values(swaps).reduce((n, demo) => n + Object.keys(demo).length, 0);
    return (
      <>
        <div className="dsv-drawer-head">
          <div>
            <h3>Properties</h3>
            <p className="dsv-muted">No component selected</p>
          </div>
        </div>
        <div className="dsv-drawer-body">
          {inView && (
            <div className="dsv-inview">
              <div className="dsv-drawer-group-label">In view</div>
              <div className="dsv-inview-title">{inView.title}</div>
              <p className="dsv-inview-count dsv-muted">
                {inView.tokens.length} token{inView.tokens.length === 1 ? "" : "s"} used here
              </p>
              {inView.tokens.length > 0 && (
                <button
                  type="button"
                  className="app-chrome-btn"
                  onClick={(event) =>
                    openScope(
                      { id: inView.id, title: inView.title, tokens: inView.tokens },
                      event.currentTarget,
                    )
                  }
                >
                  Inspect tokens
                </button>
              )}
            </div>
          )}
          <div className={`dsv-props-empty${inView ? " dsv-props-empty--hint" : ""}`}>
            <Icon name="sliders" size={20} />
            <p>
              Click a component&apos;s <b>token count badge</b> to inspect its tokens here.
            </p>
          </div>
          {valueEditCount > 0 && (
            <div className="dsv-drawer-group">
              <div className="dsv-drawer-group-label">
                Value overrides ({valueEditCount})
              </div>
              <button
                type="button"
                className="dsv-drawer-reset dsv-drawer-reset--inline"
                onClick={() => Object.keys(valueEdits).forEach(clearValueEdit)}
              >
                Revert all value overrides
              </button>
            </div>
          )}
          {totalSwaps > 0 && (
            <div className="dsv-drawer-group">
              <div className="dsv-drawer-group-label">
                Scoped swaps ({totalSwaps})
              </div>
              <button
                type="button"
                className="dsv-drawer-reset dsv-drawer-reset--inline"
                onClick={clearAll}
              >
                Reset all swaps
              </button>
            </div>
          )}
        </div>
      </>
    );
  }
  return (
    <>
      <ScopePanelHead
        title={selected.title}
        tokens={selected.tokens}
        inDialog={inDialog}
        onClose={() => selectScope(null)}
      />
      <ScopePanelBody scopeId={selected.id} tokens={selected.tokens} valueOf={valueOf} />
    </>
  );
}

export function TokenScopeTrigger({ title }: { title: string }) {
  const tokens = tokensForDemo(title);
  if (tokens.length === 0) return null;
  return <SectionScopeTrigger id={demoId(title)} title={title} tokens={tokens} />;
}

export function SectionScopeTrigger({
  id,
  title,
  tokens,
}: {
  id: string;
  title: string;
  tokens: string[];
}) {
  const { selected, swaps } = useInspector();
  if (tokens.length === 0) return null;
  const hasEdits = Object.keys(swaps[id] ?? {}).length > 0;
  const isActive = selected?.id === id;

  return (
    <button
      type="button"
      className={`dsv-token-drawer-trigger${hasEdits ? " has-edits" : ""}${isActive ? " is-active" : ""}`}
      title={`${tokens.length} tokens used here — click to inspect or edit`}
      aria-label={`${tokens.length} tokens used here — inspect`}
      aria-pressed={isActive}
      onClick={(event) => openScope({ id, title, tokens }, event.currentTarget)}
    >
      <Icon name="sliders" size={13} />
      {tokens.length}
    </button>
  );
}

export function useScopeStyle(title: string): CSSProperties | undefined {
  return useSectionScopeStyle(demoId(title));
}

export function useSectionScopeStyle(id: string): CSSProperties | undefined {
  const { swaps } = useInspector();
  return useMemo(() => scopeStyleFor(swaps, id), [swaps, id]);
}
