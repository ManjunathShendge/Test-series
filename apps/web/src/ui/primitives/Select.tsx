'use client';

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type AriaAttributes,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import styles from './Select.module.css';

type Option = { value: string; label: ReactNode; text: string; disabled: boolean };

/** Same shape handlers already read from a native select: `event.target.value`. */
export type SelectChangeEvent = { target: { value: string; name?: string | undefined } };

export interface SelectProps extends AriaAttributes {
  id?: string | undefined;
  className?: string | undefined;
  name?: string | undefined;
  value: string;
  onChange: (event: SelectChangeEvent) => void;
  disabled?: boolean | undefined;
  /** `<option>` elements, as with a native select; arrays, fragments and nulls are fine. */
  children: ReactNode;
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

function readOptions(children: ReactNode, out: Option[] = []): Option[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>;
    if (el.type === Fragment) return void readOptions(el.props.children, out);
    if (el.type !== 'option') return;
    const text = textOf(el.props.children);
    out.push({ value: String(el.props.value ?? text), label: el.props.children, text, disabled: !!el.props.disabled });
  });
  return out;
}

const GAP = 6;
const MAX_HEIGHT = 300;

/**
 * Brand dropdown used everywhere instead of the browser's native select. A drop-in
 * replacement: same `<option>` children, `value`, `onChange(e => e.target.value)`, `id`,
 * `className` and aria props. The trigger is a button (so `<label>` still names it); the
 * list opens in the top layer via the Popover API, so cards with hidden overflow and modal
 * dialogs never clip or cover it. Keyboard follows the ARIA select-only combobox pattern.
 */
export function Select({ id, className, name, value, onChange, disabled, children, ...aria }: SelectProps) {
  const options = readOptions(children);
  const autoId = useId();
  const triggerId = id ?? `${autoId}-trigger`;
  const listId = `${autoId}-list`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<{ top: number; left: number; width: number; maxHeight: number; up: boolean } | null>(null);
  const typed = useRef({ text: '', at: 0 });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  const position = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - 8;
    const above = r.top - GAP - 8;
    const up = below < Math.min(MAX_HEIGHT, 200) && above > below;
    const maxHeight = Math.max(120, Math.min(MAX_HEIGHT, up ? above : below));
    setPlace({ top: up ? r.top - GAP : r.bottom + GAP, left: r.left, width: r.width, maxHeight, up });
  }, []);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const openList = (start?: number) => {
    if (disabled || !options.length) return;
    position();
    const first = options.findIndex((o) => !o.disabled);
    setActive(start ?? (selectedIndex >= 0 ? selectedIndex : first));
    setOpen(true);
  };

  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (option.value !== value) onChange({ target: { value: option.value, name } });
    close();
  };

  // Show and hide in the top layer; fall back to plain fixed positioning without Popover.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || typeof list.showPopover !== 'function') return;
    try {
      if (open && !list.matches(':popover-open')) list.showPopover();
      if (!open && list.matches(':popover-open')) list.hidePopover();
    } catch {
      /* already in the requested state */
    }
  }, [open]);

  // Follow the trigger on scroll and resize; close on a press outside.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !listRef.current?.contains(t)) close(false);
    };
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, [open, position, close]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i]?.disabled) return i;
    return from;
  };

  const typeahead = (key: string) => {
    const now = Date.now();
    typed.current = { text: (now - typed.current.at > 600 ? '' : typed.current.text) + key.toLowerCase(), at: now };
    const q = typed.current.text;
    const from = open ? active : selectedIndex;
    const order = [...options.keys()].map((i) => (i + from + (q.length === 1 ? 1 : 0)) % options.length);
    const hit = order.find((i) => !options[i]?.disabled && options[i]?.text.toLowerCase().startsWith(q));
    if (hit === undefined) return;
    if (open) setActive(hit);
    else openList(hit);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') {
        e.preventDefault();
        openList();
      } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        typeahead(k);
      }
      return;
    }
    if (k === 'ArrowDown') setActive((a) => step(a, 1));
    else if (k === 'ArrowUp') setActive((a) => step(a, -1));
    else if (k === 'Home') setActive(step(-1, 1));
    else if (k === 'End') setActive(step(options.length, -1));
    else if (k === 'Enter' || k === ' ') choose(active);
    else if (k === 'Escape') close();
    else if (k === 'Tab') return void choose(active);
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) typeahead(k);
    else return;
    e.preventDefault();
  };

  const placeholder = !selected || selected.value === '';

  return (
    <span className={styles.root}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        disabled={disabled}
        className={`${styles.trigger} ${className ?? ''}`}
        data-open={open || undefined}
        onClick={(e) => {
          // A wrapping <label> forwards its clicks here; ignore the ones from inside the list.
          if (listRef.current?.contains(e.target as Node)) return;
          if (open) close();
          else openList();
        }}
        onKeyDown={onKeyDown}
        {...aria}
      >
        <span className={`${styles.value} ${placeholder ? styles.placeholder : ''}`}>{selected?.label ?? ''}</span>
        <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-labelledby={triggerId}
        tabIndex={-1}
        popover="manual"
        className={styles.list}
        data-open={open || undefined}
        data-up={place?.up || undefined}
        style={place ? { top: place.top, left: place.left, minWidth: place.width, maxHeight: place.maxHeight } : undefined}
        // Keep focus on the trigger, and stop a wrapping <label> from re-opening the list.
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => e.preventDefault()}
      >
        {options.map((o, i) => (
          <li
            key={`${o.value}-${i}`}
            id={`${listId}-${i}`}
            role="option"
            data-index={i}
            aria-selected={i === selectedIndex}
            aria-disabled={o.disabled || undefined}
            data-active={i === active || undefined}
            className={styles.option}
            onPointerMove={() => !o.disabled && active !== i && setActive(i)}
            onClick={() => choose(i)}
          >
            <span className={styles.optionText}>{o.label}</span>
            {i === selectedIndex ? (
              <svg className={styles.check} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </li>
        ))}
      </ul>
    </span>
  );
}
