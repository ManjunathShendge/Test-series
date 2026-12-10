import { describe, expect, it } from 'vitest';
import type { Profile } from '@exam-prep/contracts';
import { landingFor, workspaceOfPath, workspacesFor } from '@/lib/auth/workspaces';

const EXAM = '11111111-1111-4111-8111-111111111111';

function profile(over: Partial<Profile> = {}): Profile {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'person@example.test',
    fullName: 'Test Person',
    preferredLanguage: 'en',
    preparationStage: 'starting',
    targetExamIds: [EXAM],
    roles: ['student'],
    adminAccess: { ops: false, finance: false, super: false },
    ageConfirmed: true,
    onboarded: true,
    ...over,
  };
}

const ids = (p: Profile) => workspacesFor(p).map((w) => w.id);
const ops = { ops: true, finance: false, super: false };

describe('workspacesFor', () => {
  it('gives a student only the student side', () => {
    expect(ids(profile())).toEqual(['student']);
  });

  it('adds each staff workspace the roles allow, most privileged first', () => {
    expect(ids(profile({ roles: ['student', 'examiner'] }))).toEqual(['examiner', 'student']);
    expect(ids(profile({ roles: ['qc_reviewer'] }))).toEqual(['review', 'student']);
    expect(ids(profile({ roles: ['examiner', 'qc_reviewer'] }))).toEqual(['review', 'examiner', 'student']);
    // Operations admins supervise QC, so they also get the review workspace.
    expect(ids(profile({ roles: ['admin'], adminAccess: ops }))).toEqual(['admin', 'review', 'student']);
  });

  it('does not count the admin role without a permission flag', () => {
    expect(ids(profile({ roles: ['admin'] }))).toEqual(['student']);
  });

  it('points the student side at onboarding until it is complete', () => {
    const student = workspacesFor(profile({ onboarded: false })).find((w) => w.id === 'student')!;
    expect(student.href).toBe('/onboarding');
  });
});

describe('workspaceOfPath', () => {
  it('maps staff prefixes and treats everything else as the student side', () => {
    expect(workspaceOfPath('/admin')).toBe('admin');
    expect(workspaceOfPath('/admin/payouts?x=1')).toBe('admin');
    expect(workspaceOfPath('/review/abc')).toBe('review');
    expect(workspaceOfPath('/examiner/apply')).toBe('examiner');
    expect(workspaceOfPath('/exams/ssc')).toBe('student');
    // A prefix match needs a path boundary.
    expect(workspaceOfPath('/administer')).toBe('student');
    expect(workspaceOfPath('/reviews')).toBe('student');
  });
});

describe('landingFor', () => {
  it('sends a single-role account straight to its workspace', () => {
    expect(landingFor(profile(), null, null)).toBe(`/exams/${EXAM}`);
    expect(landingFor(profile({ roles: ['examiner'] }), null, null)).toBe('/examiner');
    expect(landingFor(profile({ roles: ['qc_reviewer'] }), null, null)).toBe('/review');
    expect(landingFor(profile({ roles: ['admin'], adminAccess: ops }), null, null)).toBe('/admin');
  });

  it('returns a multi-role account to the workspace it used last, if it still has it', () => {
    const both = profile({ roles: ['examiner', 'qc_reviewer'] });
    expect(landingFor(both, null, null)).toBe('/review');
    expect(landingFor(both, null, 'examiner')).toBe('/examiner');
    expect(landingFor(both, null, 'student')).toBe(`/exams/${EXAM}`);
    // Lost access since: fall back to the default order.
    expect(landingFor(both, null, 'admin')).toBe('/review');
  });

  it('honours a requested page and lets staff areas skip student onboarding', () => {
    const fresh = profile({ roles: ['qc_reviewer'], onboarded: false });
    expect(landingFor(fresh, '/review/abc', null)).toBe('/review/abc');
    expect(landingFor(fresh, null, null)).toBe('/review');
    expect(landingFor(fresh, '/exams/ssc', null)).toBe('/onboarding?next=%2Fexams%2Fssc');
    expect(landingFor(profile({ onboarded: false }), '/examiner/apply', null)).toBe('/examiner/apply');
    expect(landingFor(profile({ onboarded: false }), null, null)).toBe('/onboarding');
  });
});
