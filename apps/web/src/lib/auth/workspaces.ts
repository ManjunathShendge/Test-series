import type { Profile } from '@exam-prep/contracts';
import type { IconName } from '@/ui/icons/Icon';
import { isAdmin, isExaminer, isReviewer } from './access';

/*
 * Workspaces: the areas of the website one account can work in. A person can hold several roles
 * (DECISIONS "Database schema source": roles live in profiles.roles), so they get several
 * workspaces and switch between them without signing out. Built on the access rules in
 * access.ts, which mirror the API; the API still authorizes every call.
 */

export type WorkspaceId = 'admin' | 'review' | 'examiner' | 'student';

export interface Workspace {
  id: WorkspaceId;
  label: string;
  description: string;
  href: string;
  icon: IconName;
}

/**
 * Where a student goes when nothing else was requested: their first target exam, whose page
 * leads with a free test (PRD 6.1 step 3, until the home feed exists), or the exam list.
 */
export function homeFor(profile: Profile): string {
  const first = profile.targetExamIds[0];
  return first ? `/exams/${first}` : '/exams';
}

/** Every workspace this account can open, most privileged first; Student is always last. */
export function workspacesFor(profile: Profile): Workspace[] {
  const list: Workspace[] = [];
  if (isAdmin(profile)) {
    list.push({ id: 'admin', label: 'Admin console', description: 'Catalogue, users, payments and operations', href: '/admin', icon: 'dashboard' });
  }
  if (isReviewer(profile)) {
    list.push({ id: 'review', label: 'QC review', description: 'Review queue and student reports', href: '/review', icon: 'shield' });
  }
  if (isExaminer(profile)) {
    list.push({ id: 'examiner', label: 'Examiner workspace', description: 'Your tests, series and earnings', href: '/examiner', icon: 'file' });
  }
  list.push({
    id: 'student',
    label: 'Student',
    description: 'Practise tests and see your results',
    href: profile.onboarded ? homeFor(profile) : '/onboarding',
    icon: 'award',
  });
  return list;
}

const within = (path: string, base: string) =>
  path === base || path.startsWith(`${base}/`) || path.startsWith(`${base}?`) || path.startsWith(`${base}#`);

/** The workspace a path belongs to; anything outside the staff areas is the student website. */
export function workspaceOfPath(path: string): WorkspaceId {
  if (within(path, '/admin')) return 'admin';
  if (within(path, '/review')) return 'review';
  if (within(path, '/examiner')) return 'examiner';
  return 'student';
}

const storageKey = (profileId: string) => `mmp.workspace.${profileId}`;

/** Remembers the last workspace per account in this browser, so the next sign-in returns there. */
export function rememberWorkspace(profileId: string, id: WorkspaceId): void {
  try {
    window.localStorage.setItem(storageKey(profileId), id);
  } catch {
    /* private mode or storage blocked: landing falls back to the default order */
  }
}

export function lastWorkspace(profileId: string): WorkspaceId | null {
  try {
    const value = window.localStorage.getItem(storageKey(profileId));
    return value === 'admin' || value === 'review' || value === 'examiner' || value === 'student' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Where to send someone after sign-in.
 * 1. A requested page wins. Staff areas and the examiner application skip student onboarding (each
 *    area checks access itself and explains when there is none); student pages need onboarding.
 * 2. Otherwise the workspace they used last in this browser, if they still have it.
 * 3. Otherwise their first workspace: admin, then QC review, then examiner, then student.
 */
export function landingFor(profile: Profile, requested: string | null, last: WorkspaceId | null = lastWorkspace(profile.id)): string {
  if (requested) {
    if (workspaceOfPath(requested) !== 'student') return requested;
    return profile.onboarded ? requested : `/onboarding?next=${encodeURIComponent(requested)}`;
  }
  const list = workspacesFor(profile);
  const pick = list.find((w) => w.id === last) ?? list[0]!;
  return pick.href;
}
