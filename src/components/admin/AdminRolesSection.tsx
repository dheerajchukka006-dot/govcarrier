import React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import {
  ALL_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  SUPER_ADMIN_EMAILS,
} from '../../lib/adminConfig';
import type { AdminUserRecord } from '../../types/govcareer';

interface AdminRolesSectionProps {
  staffUsers: AdminUserRecord[];
  isSuperAdmin: boolean;
  onOpenUser: (uid: string) => void;
}

const PERMISSION_ROWS: Array<{ key: keyof (typeof ROLE_PERMISSION_MATRIX)['super_admin']; label: string }> = [
  { key: 'accessAdminConsole', label: 'Access Admin Console' },
  { key: 'viewUsers', label: 'View User Directory & Profiles' },
  { key: 'manageAccountStatus', label: 'Suspend / Reactivate / Password Reset' },
  { key: 'manageRoles', label: 'Assign Lower Administrative Roles' },
  { key: 'viewSecurityAnalytics', label: 'View Login & Security Telemetry' },
  { key: 'viewAuditLogs', label: 'Read Immutable Audit Logs' },
  { key: 'exportUserData', label: 'Export Permitted User CSV' },
  { key: 'manageRecruitments', label: 'Verify & Publish Recruitments' },
  { key: 'manageSources', label: 'Monitor Official Sources' },
  { key: 'reviewIssues', label: 'Review Reported Issues' },
];

export const AdminRolesSection: React.FC<AdminRolesSectionProps> = ({
  staffUsers,
  isSuperAdmin,
  onOpenUser,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-bold text-[#211B35]">Roles & Access Control</h2>
        <p className="text-xs text-[#77718B]">
          Super Admin privileges are locked server-side and in Firestore rules to exactly two verified identities. No domain-wide matching or self-promotion is permitted.
        </p>
      </div>

      <div className="rounded-2xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#211B35]">
          <ShieldCheck className="w-5 h-5 text-[#7050D8]" />
          <h3 className="font-display text-sm font-bold">Authorised Super Administrators (Immutable Allowlist)</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SUPER_ADMIN_EMAILS.map((email) => (
            <div key={email} className="rounded-xl bg-white border border-[#D9C8FF] px-4 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono-num text-xs font-semibold text-[#211B35] truncate">{email}</p>
                <p className="text-[11px] text-[#77718B]">Exact match · Email verification required</p>
              </div>
              <Lock className="w-4 h-4 text-[#7050D8] shrink-0" />
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#77718B]">
          Additional Super Admin accounts cannot be created via the interface or API. Only these two accounts may assign lower roles (Administrator, Recruitment Verifier, Moderator) or revert accounts to Candidate/User.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 overflow-hidden">
        <div className="px-5 py-4 border-b border-[#7050D8]/10">
          <h3 className="font-display text-sm font-bold text-[#211B35]">Permission Matrix</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold border-b border-[#7050D8]/10">
              <tr>
                <th className="py-3 px-4">Capability</th>
                {ALL_ROLES.map((r) => (
                  <th key={r} className="py-3 px-3 text-center whitespace-nowrap">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#7050D8]/8">
              {PERMISSION_ROWS.map((row) => (
                <tr key={row.key}>
                  <td className="py-2.5 px-4 font-medium text-[#211B35]">{row.label}</td>
                  {ALL_ROLES.map((role) => {
                    const allowed = ROLE_PERMISSION_MATRIX[role][row.key];
                    return (
                      <td
                        key={role}
                        className={`py-2.5 px-3 text-center font-semibold ${
                          allowed ? 'text-[#15803D]' : 'text-[#77718B]/50'
                        }`}
                      >
                        {allowed ? 'Allowed' : 'No'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {ALL_ROLES.map((role) => (
          <div key={role} className="rounded-2xl bg-white border border-[#7050D8]/12 p-4 space-y-1.5">
            <h4 className="font-display text-sm font-bold text-[#211B35]">{ROLE_LABELS[role]}</h4>
            <p className="text-xs text-[#77718B] leading-relaxed">{ROLE_DESCRIPTIONS[role]}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 overflow-hidden">
        <div className="px-5 py-4 border-b border-[#7050D8]/10">
          <h3 className="font-display text-sm font-bold text-[#211B35]">
            Assigned Administrative & Staff Accounts ({staffUsers.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold border-b border-[#7050D8]/10">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Assigned Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#7050D8]/8">
              {staffUsers.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3 px-4 font-semibold text-[#211B35]">{u.displayName}</td>
                  <td className="py-3 px-4 text-[#77718B]">{u.email}</td>
                  <td className="py-3 px-4 font-semibold text-[#7050D8]">{ROLE_LABELS[u.role]}</td>
                  <td className="py-3 px-4 capitalize text-[#211B35]">{u.accountStatus}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => onOpenUser(u.uid)}
                      className="text-xs font-semibold text-[#7050D8] hover:underline cursor-pointer"
                    >
                      {isSuperAdmin ? 'Inspect / Manage' : 'Inspect'}
                    </button>
                  </td>
                </tr>
              ))}
              {staffUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#77718B]">
                    No staff accounts recorded in Firestore yet. Sign in with an authorised Super Admin account or assign lower roles from the User Directory.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
