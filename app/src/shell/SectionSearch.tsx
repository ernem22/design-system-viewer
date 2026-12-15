import { useEffect, useRef, useState } from "react";
import { Icon } from "../lib/icons.tsx";

export interface SectionSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  /** Form name for the input (autofill/name hygiene, issue #224). */
  name?: string;
  /** True only for the visible tab's rail so `/` focuses the active search. */
  active?: boolean;
}

/** Narrows the rail's visible rows by label (see Rail's `searching` prop —
    the caller filters, Rail just renders the groups it is handed). Search
    lives in the rail frame, not the topbar. Escape clears the query and is
    consumed here so it never reaches a layout-level keydown. */
export function SectionSearch({
  value,
  onChange,
  placeholder = "Search…",
  ariaLabel = "Search components",
  name,
  active = true,
}: SectionSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!active) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable)
      ) {
        return;
      }
      if (!inputRef.current) return;
      e.preventDefault();
      inputRef.current.focus();
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [active]);

  return (
    <div className="app-rail-search">
      <Icon name="search" size={14} />
      <input
        ref={inputRef}
        type="search"
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onChange("");
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
        >
          <Icon name="x" size={13} />
        </button>
      ) : (
        !focused && (
          <kbd className="app-rail-kbd" aria-hidden="true">
            /
          </kbd>
        )
      )}
    </div>
  );
}
