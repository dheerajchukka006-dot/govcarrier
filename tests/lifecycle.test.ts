import assert from 'node:assert/strict';
import {
  computeLifecycleState,
  evaluateExpiryBatch,
  isActiveRecruitment,
  isArchivedRecruitment,
} from '../src/lib/lifecycle.ts';
import type { Recruitment } from '../src/types/govcareer.ts';

const baseRec: Recruitment = {
  id: 'rec-test',
  orgName: 'UPSC',
  title: 'Test Recruitment Notice',
  category: 'Central Government',
  jurisdiction: 'central',
  officialPageUrl: 'https://upsc.gov.in',
  verificationStatus: 'published',
  createdBy: 'admin-1',
};

const refToday = '2026-06-15';

// 1. Active open window (> 7 days left)
{
  const rec = { ...baseRec, deadline: '2026-07-01' };
  const state = computeLifecycleState(rec, refToday);
  assert.equal(state.isActive, true);
  assert.equal(state.isArchived, false);
  assert.equal(state.isClosingSoon, false);
  assert.equal(state.daysRemaining, 16);
}

// 2. Closing soon (<= 7 days left)
{
  const rec = { ...baseRec, deadline: '2026-06-20' };
  const state = computeLifecycleState(rec, refToday);
  assert.equal(state.isActive, true);
  assert.equal(state.isClosingSoon, true);
  assert.equal(state.computedStatus, 'closing_soon');
  assert.equal(state.daysRemaining, 5);
}

// 3. Closes today (0 days left) remains active
{
  const rec = { ...baseRec, deadline: '2026-06-15' };
  const state = computeLifecycleState(rec, refToday);
  assert.equal(state.isActive, true);
  assert.equal(state.isArchived, false);
  assert.equal(state.statusLabel, 'Closes today');
}

// 4. Expired after deadline passes -> excluded from active, kept in archive
{
  const rec = { ...baseRec, deadline: '2026-06-14' };
  const state = computeLifecycleState(rec, refToday);
  assert.equal(state.computedStatus, 'expired');
  assert.equal(state.isActive, false);
  assert.equal(state.isArchived, true);
  assert.equal(isActiveRecruitment(rec, refToday), false);
  assert.equal(isArchivedRecruitment(rec, refToday), true);
}

// 5. Officially extended deadline overrides old expired deadline
{
  const rec: Recruitment = {
    ...baseRec,
    deadline: '2026-06-10',
    originalDeadline: '2026-06-10',
    effectiveDeadline: '2026-07-10',
    deadlineExtended: true,
    verificationStatus: 'expired',
  };
  const state = computeLifecycleState(rec, refToday);
  assert.equal(state.isActive, true);
  assert.equal(state.isArchived, false);
  assert.equal(state.deadlineExtended, true);
  assert.equal(state.effectiveDeadline, '2026-07-10');
  assert.equal(state.computedStatus, 'amended');
}

// 6. Cancelled notice stays archived even if future deadline
{
  const rec: Recruitment = {
    ...baseRec,
    deadline: '2026-08-01',
    verificationStatus: 'cancelled',
  };
  const state = computeLifecycleState(rec, refToday);
  assert.equal(state.isActive, false);
  assert.equal(state.isArchived, true);
  assert.equal(state.computedStatus, 'cancelled');
}

// 7. Batch sweep reports transitions accurately
{
  const batch = evaluateExpiryBatch(
    [
      { ...baseRec, id: 'open-1', deadline: '2026-07-20' },
      { ...baseRec, id: 'soon-1', deadline: '2026-06-18' },
      { ...baseRec, id: 'exp-1', deadline: '2026-06-01' },
      {
        ...baseRec,
        id: 'ext-1',
        originalDeadline: '2026-06-01',
        effectiveDeadline: '2026-07-05',
        deadlineExtended: true,
        verificationStatus: 'expired',
      },
      { ...baseRec, id: 'draft-1', deadline: '2026-06-01', verificationStatus: 'pending_review' },
    ],
    refToday
  );
  assert.equal(batch.summary.active, 3);
  assert.equal(batch.summary.closingSoon, 1);
  assert.equal(batch.summary.extended, 1);
  assert.equal(batch.summary.expired, 1);
  assert.equal(batch.summary.pendingReview, 1);
  assert.equal(batch.transitions.length, 3);
}

console.log('All 7 GovCareer IST lifecycle & expiry regression tests passed.');
