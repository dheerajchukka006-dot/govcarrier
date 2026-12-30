import type { UserProfile, UserRole } from '../types/govcareer.ts';

/**
 * Exact explicitly authorised Super Administrator identities.
 * Case-insensitive comparison after trimming & lowercasing.
 * NO unrestricted email-domain matching is permitted anywhere.
 */
export const SUPER_ADMIN_EMAILS = [
  'dheerajchukka886@gmail.com',
  '325103310057@gvpce.ac.in',
] as const;

export const ASSIGNABLE_NON_SUPER_ROLES: ReadonlyArray<Exclude<UserRole, 'super_admin'>> = [
  'candidate',
  'moderator',
  'verifier',
  'admin',
];

export const ALL_ROLES: ReadonlyArray<UserRole> = [
  'super_admin',
  'admin',
  'verifier',
  'moderator',
  'candidate',
];

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function isSuperAdminEmail(email?: string | null, emailVerified?: boolean | null): boolean {
  if (!emailVerified) return false;
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return (SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export function isAllowlistedSuperAdminIdentity(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return (SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Administrator',
  verifier: 'Recruitment Verifier',
  moderator: 'Moderator',
  candidate: 'Candidate / User',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  super_admin:
    'Restricted exclusively to the two explicitly authorised Super Administrator emails. Full control over platform administration, roles, accounts, audit logs, security monitoring, and recruitment operations.',
  admin:
    'Operational administrator authorised to manage users, review reports, inspect security analytics, monitor sources, and publish verified recruitment notices. Cannot assign roles or create Super Admins.',
  verifier:
    'Authorised to inspect sources, extract official notices, verify pending recruitment records, track closing dates, and manage examination events.',
  moderator:
    'Authorised to review reported issues, assist with candidate notices, and flag suspicious activity. Cannot manage roles or suspend user accounts.',
  candidate:
    'Standard verified user account with private access to their own profile, eligibility matcher, saved opportunities, application tracker, notifications, and prep attempts.',
};

export const ROLE_PERMISSION_MATRIX: Record<
  UserRole,
  {
    accessAdminConsole: boolean;
    viewUsers: boolean;
    manageAccountStatus: boolean;
    manageRoles: boolean;
    viewSecurityAnalytics: boolean;
    viewAuditLogs: boolean;
    exportUserData: boolean;
    manageRecruitments: boolean;
    manageSources: boolean;
    reviewIssues: boolean;
  }
> = {
  super_admin: {
    accessAdminConsole: true,
    viewUsers: true,
    manageAccountStatus: true,
    manageRoles: true,
    viewSecurityAnalytics: true,
    viewAuditLogs: true,
    exportUserData: true,
    manageRecruitments: true,
    manageSources: true,
    reviewIssues: true,
  },
  admin: {
    accessAdminConsole: true,
    viewUsers: true,
    manageAccountStatus: true,
    manageRoles: false,
    viewSecurityAnalytics: true,
    viewAuditLogs: true,
    exportUserData: true,
    manageRecruitments: true,
    manageSources: true,
    reviewIssues: true,
  },
  verifier: {
    accessAdminConsole: true,
    viewUsers: false,
    manageAccountStatus: false,
    manageRoles: false,
    viewSecurityAnalytics: false,
    viewAuditLogs: true,
    exportUserData: false,
    manageRecruitments: true,
    manageSources: true,
    reviewIssues: false,
  },
  moderator: {
    accessAdminConsole: true,
    viewUsers: false,
    manageAccountStatus: false,
    manageRoles: false,
    viewSecurityAnalytics: false,
    viewAuditLogs: false,
    exportUserData: false,
    manageRecruitments: false,
    manageSources: false,
    reviewIssues: true,
  },
  candidate: {
    accessAdminConsole: false,
    viewUsers: false,
    manageAccountStatus: false,
    manageRoles: false,
    viewSecurityAnalytics: false,
    viewAuditLogs: false,
    exportUserData: false,
    manageRecruitments: false,
    manageSources: false,
    reviewIssues: false,
  },
};

export function computeProfileCompletion(profile: Partial<UserProfile>): number {
  const checks = [
    Boolean(profile.displayName && profile.displayName.trim()),
    Boolean(profile.email && profile.email.trim()),
    Boolean(profile.state && profile.state.trim()),
    Boolean(profile.dob && profile.dob.trim()),
    Boolean(profile.category && profile.category.trim()),
    Boolean(profile.highestQualification && profile.highestQualification.trim()),
    Boolean(profile.stream && profile.stream.trim()),
    typeof profile.marksPercent === 'number' && profile.marksPercent > 0,
    Boolean(Array.isArray(profile.preferredLocations) && profile.preferredLocations.length > 0),
    Boolean(Array.isArray(profile.preferredCategories) && profile.preferredCategories.length > 0),
  ];
  const filled = checks.filter(Boolean).length;
  return Math.round((filled / checks.length) * 100);
}

export function parseUserAgentSummary(userAgent?: string | null): {
  browserFamily: string;
  os: string;
  deviceCategory: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown';
} {
  const ua = (userAgent || '').trim();
  if (!ua) {
    return { browserFamily: 'Unknown', os: 'Unknown', deviceCategory: 'Unknown' };
  }

  let browserFamily = 'Other';
  if (/Edg\//i.test(ua)) browserFamily = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browserFamily = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browserFamily = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserFamily = 'Safari';
  else if (/Firefox\//i.test(ua)) browserFamily = 'Firefox';
  else if (/curl|node|undici|Postman/i.test(ua)) browserFamily = 'API Client';

  let os = 'Other';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceCategory: 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown' = 'Desktop';
  if (/iPad|Tablet|SM-T/i.test(ua)) deviceCategory = 'Tablet';
  else if (/Mobile|iPhone|Android/i.test(ua)) deviceCategory = 'Mobile';
  else if (browserFamily === 'API Client') deviceCategory = 'Unknown';

  return { browserFamily, os, deviceCategory };
}

export function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = raw.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
