'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { Profile } from '@exam-prep/contracts';
import { rememberWorkspace, workspacesFor, type WorkspaceId } from '@/lib/auth/workspaces';
import { Icon } from '@/ui/icons/Icon';
import styles from './WorkspaceSwitcher.module.css';

/**
 * Switch between the workspaces one account can use (admin, QC review, examiner, student)
 * without signing out. Renders nothing for someone with a single workspace. A disclosure
 * of plain links: Tab reaches every option, Escape or a press outside closes it.
 */
export function WorkspaceSwitcher({ profile, current }: { profile: Profile; current: WorkspaceId }) {
  const workspaces = workspacesFor(profile);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Shown with two or more workspaces, or when this area is not one of them (an examiner applicant).
  const active = workspaces.find((w) => w.id === current);
  if (workspaces.length < 2 && active) return null;
  const label = active?.label ?? 'Choose a workspace';

  return (
    <div ref={rootRef} className={styles.root}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Workspace: ${label}. Switch workspace`}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="grid" size={18} />
        <span className={styles.triggerText}>
          <small>Workspace</small>
          <b>{label}</b>
        </span>
        <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id={listId} className={styles.panel} hidden={!open}>
        <p className={styles.heading}>Switch workspace</p>
        <ul className={styles.list}>
          {workspaces.map((w) => (
            <li key={w.id}>
              <Link
                href={w.href}
                className={styles.item}
                aria-current={w.id === current ? 'true' : undefined}
                onClick={() => {
                  rememberWorkspace(profile.id, w.id);
                  setOpen(false);
                }}
              >
                <span className={styles.itemIcon}>
                  <Icon name={w.icon} size={18} />
                </span>
                <span className={styles.itemText}>
                  <b>{w.label}</b>
                  <small>{w.description}</small>
                </span>
                {w.id === current ? (
                  <span className={styles.check}>
                    <Icon name="check" size={18} label="Current workspace" />
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
