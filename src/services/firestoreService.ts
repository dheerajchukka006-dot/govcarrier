import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CANONICAL_INDIAN_ORGANISATIONS } from '../data/indianCatalog';
import { db, handleFirestoreError, OperationType, sanitizeId } from '../lib/firebase';
import { computeLifecycleState, getTodayIST, type ExpiryTransition } from '../lib/lifecycle';
import type {
  ApplicationItem,
  ApplicationStatus,
  AuditLog,
  ExamEvent,
  NotificationItem,
  OfficialSource,
  Organisation,
  PrepAttempt,
  Recruitment,
  SavedJob,
  UserProfile,
} from '../types/govcareer';

const PUBLIC_RECRUITMENT_STATUSES = [
  'verified',
  'published',
  'amended',
  'closing_soon',
  'closed',
  'expired',
  'cancelled',
];

export async function fetchOrganisations(max = 100): Promise<Organisation[]> {
  try {
    const q = query(collection(db, 'organisations'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Organisation).sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'organisations');
  }
}

export async function fetchSources(max = 250): Promise<OfficialSource[]> {
  try {
    const q = query(collection(db, 'sources'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as OfficialSource).sort((a, b) => a.orgName.localeCompare(b.orgName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sources');
  }
}

export async function fetchPublicRecruitments(max = 500): Promise<Recruitment[]> {
  try {
    const q = query(
      collection(db, 'recruitments'),
      where('verificationStatus', 'in', PUBLIC_RECRUITMENT_STATUSES),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Recruitment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'recruitments');
  }
}

export async function fetchAllRecruitmentsAdmin(max = 500): Promise<Recruitment[]> {
  try {
    const q = query(collection(db, 'recruitments'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Recruitment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'recruitments');
  }
}

export async function fetchPublicExamEvents(max = 80): Promise<ExamEvent[]> {
  try {
    const q = query(
      collection(db, 'examEvents'),
      where('verificationStatus', 'in', ['verified', 'published']),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ExamEvent)
      .sort((a, b) => (a.eventDate || '').localeCompare(b.eventDate || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'examEvents');
  }
}

export async function fetchAllExamEventsAdmin(max = 120): Promise<ExamEvent[]> {
  try {
    const q = query(collection(db, 'examEvents'), limit(max));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ExamEvent)
      .sort((a, b) => (a.eventDate || '').localeCompare(b.eventDate || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'examEvents');
  }
}

export async function fetchSavedJobs(userId: string): Promise<SavedJob[]> {
  const path = `users/${userId}/savedJobs`;
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SavedJob);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveRecruitmentForUser(
  userId: string,
  rec: Recruitment,
  collectionName = 'General'
): Promise<void> {
  const path = `users/${userId}/savedJobs/${rec.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'savedJobs', rec.id), {
      userId,
      recId: rec.id,
      title: rec.title.slice(0, 200),
      orgName: rec.orgName.slice(0, 160),
      category: (rec.category || '').slice(0, 60),
      deadline: (rec.deadline || '').slice(0, 40),
      collectionName: collectionName.slice(0, 60),
      notes: '',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeSavedJob(userId: string, recId: string): Promise<void> {
  const path = `users/${userId}/savedJobs/${recId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'savedJobs', recId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchApplications(userId: string): Promise<ApplicationItem[]> {
  const path = `users/${userId}/applications`;
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ApplicationItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createApplication(
  userId: string,
  input: { recId?: string; title: string; orgName: string; status: ApplicationStatus; deadline?: string; reminderDate?: string; notes?: string }
): Promise<void> {
  const id = sanitizeId(input.recId ? `app-${input.recId}` : `app-${Date.now()}`);
  const path = `users/${userId}/applications/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'applications', id), {
      id,
      userId,
      recId: (input.recId || '').slice(0, 128),
      title: input.title.trim().slice(0, 200),
      orgName: input.orgName.trim().slice(0, 160),
      status: input.status,
      deadline: (input.deadline || '').slice(0, 40),
      reminderDate: (input.reminderDate || '').slice(0, 40),
      notes: (input.notes || '').slice(0, 600),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateApplication(
  userId: string,
  appId: string,
  patch: { status?: ApplicationStatus; deadline?: string; reminderDate?: string; notes?: string }
): Promise<void> {
  const path = `users/${userId}/applications/${appId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'applications', appId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteApplication(userId: string, appId: string): Promise<void> {
  const path = `users/${userId}/applications/${appId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'applications', appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchNotifications(userId: string): Promise<NotificationItem[]> {
  const path = `users/${userId}/notifications`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch {
    try {
      const q2 = query(collection(db, path), limit(40));
      const snap = await getDocs(q2);
      return snap.docs.map((d) => d.data() as NotificationItem);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

export async function markNotificationRead(userId: string, notifId: string): Promise<void> {
  const path = `users/${userId}/notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'notifications', notifId), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordPrepAttempt(
  userId: string,
  attempt: { subject: string; totalQuestions: number; correctAnswers: number; isAIGenerated: boolean }
): Promise<void> {
  const id = `prep-${Date.now()}`;
  const path = `users/${userId}/prepAttempts/${id}`;
  const scorePercent = Math.round((attempt.correctAnswers / attempt.totalQuestions) * 100);
  try {
    await setDoc(doc(db, 'users', userId, 'prepAttempts', id), {
      id,
      userId,
      subject: attempt.subject.slice(0, 80),
      totalQuestions: attempt.totalQuestions,
      correctAnswers: attempt.correctAnswers,
      scorePercent,
      isAIGenerated: attempt.isAIGenerated,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchPrepAttempts(userId: string): Promise<PrepAttempt[]> {
  const path = `users/${userId}/prepAttempts`;
  try {
    const q = query(collection(db, path), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PrepAttempt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// Admin operations
export async function logAdminAction(
  actorUid: string,
  actorEmail: string,
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string,
  extra?: { actorRole?: string; result?: 'success' | 'denied' | 'failed'; reason?: string }
): Promise<void> {
  const id = `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      actorUid,
      actorEmail: actorEmail.slice(0, 180),
      action: action.slice(0, 80),
      targetCollection: targetCollection.slice(0, 80),
      targetId: targetId.slice(0, 128),
      summary: summary.slice(0, 400),
      result: extra?.result || 'success',
      createdAt: serverTimestamp(),
    };
    if (extra?.actorRole) payload.actorRole = extra.actorRole.slice(0, 40);
    if (extra?.reason) payload.reason = extra.reason.slice(0, 400);
    await setDoc(doc(db, 'auditLogs', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function fetchAuditLogs(max = 50): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'auditLogs'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function fetchUsersAdmin(max = 100): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function initializeCanonicalDirectory(actorUid: string, actorEmail: string): Promise<number> {
  const batch = writeBatch(db);
  for (const org of CANONICAL_INDIAN_ORGANISATIONS) {
    batch.set(doc(db, 'organisations', org.id), {
      id: org.id,
      name: org.name,
      shortName: org.shortName,
      category: org.category,
      jurisdiction: org.jurisdiction,
      state: org.state,
      officialUrl: org.officialUrl,
      recruitmentUrl: org.recruitmentUrl,
      description: org.description,
      monitoringStatus: 'manual_verification',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const srcId = `src-${org.id}`;
    batch.set(doc(db, 'sources', srcId), {
      id: srcId,
      orgId: org.id,
      orgName: org.name,
      department: org.department,
      officialUrl: org.officialUrl,
      recruitmentUrl: org.recruitmentUrl,
      category: org.category,
      jurisdiction: org.jurisdiction,
      state: org.state,
      method: 'manual',
      frequency: 'Manual verification',
      healthStatus: 'manual_only',
      failureCount: 0,
      notes: 'Official Indian government portal registered in canonical directory. Automated crawling is not enabled; verify notices via official page or AI extraction review.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  await logAdminAction(
    actorUid,
    actorEmail,
    'INIT_DIRECTORY',
    'organisations',
    'canonical-india',
    `Registered ${CANONICAL_INDIAN_ORGANISATIONS.length} official Indian recruitment organisations and source entries.`
  );
  return CANONICAL_INDIAN_ORGANISATIONS.length;
}

export async function upsertRecruitment(
  rec: Omit<Recruitment, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actorEmail: string
): Promise<void> {
  const id = sanitizeId(rec.id || `${rec.orgName}-${rec.title}-${Date.now()}`);
  const path = `recruitments/${id}`;
  const effectiveDeadline = (rec.effectiveDeadline || rec.deadline || '').trim();
  const originalDeadline = (rec.originalDeadline || rec.deadline || '').trim();
  const nowIso = new Date().toISOString();
  const normalizedPayload = {
    ...rec,
    deadline: effectiveDeadline || rec.deadline || '',
    effectiveDeadline,
    originalDeadline,
    deadlineExtended: Boolean(
      rec.deadlineExtended ||
        (effectiveDeadline && originalDeadline && effectiveDeadline !== originalDeadline)
    ),
    lastVerifiedAt: (rec.lastVerifiedAt || nowIso).slice(0, 40),
    amendmentHistory: (rec.amendmentHistory || []).slice(-15),
    streams: (rec.streams || []).slice(0, 15),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, 'recruitments', id), {
        ...normalizedPayload,
        id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { createdBy: _c, id: _i, ...rest } = normalizedPayload;
      await updateDoc(doc(db, 'recruitments', id), {
        ...rest,
        updatedAt: serverTimestamp(),
      });
    }
    await logAdminAction(
      rec.createdBy,
      actorEmail,
      isNew ? 'CREATE_RECRUITMENT' : 'UPDATE_RECRUITMENT',
      'recruitments',
      id,
      `${isNew ? 'Created' : 'Updated'} ${rec.title} (${rec.verificationStatus})`
    );
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function applyLifecycleTransitions(
  transitions: ExpiryTransition[],
  actorUid: string,
  actorEmail: string
): Promise<number> {
  if (transitions.length === 0) return 0;
  const nowIso = new Date().toISOString();
  let applied = 0;
  for (const t of transitions) {
    const path = `recruitments/${t.id}`;
    try {
      const patch: Record<string, unknown> = {
        verificationStatus: t.nextStatus,
        lastVerifiedAt: nowIso.slice(0, 40),
        updatedAt: serverTimestamp(),
      };
      if (t.nextStatus === 'expired' || t.nextStatus === 'closed') {
        patch.archivedAt = nowIso.slice(0, 40);
      }
      await updateDoc(doc(db, 'recruitments', t.id), patch);
      applied += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }
  await logAdminAction(
    actorUid,
    actorEmail,
    'LIFECYCLE_SWEEP_IST',
    'recruitments',
    `sweep-${getTodayIST()}`,
    `Applied ${applied} IST lifecycle transition(s): ${transitions
      .slice(0, 4)
      .map((t) => `${t.id} ${t.previousStatus}->${t.nextStatus}`)
      .join(', ')}${transitions.length > 4 ? '…' : ''}`
  );
  return applied;
}

export async function extendRecruitmentDeadline(
  rec: Recruitment,
  newDeadline: string,
  amendmentNote: string,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  const path = `recruitments/${rec.id}`;
  const cleanNewDeadline = newDeadline.trim();
  const originalDeadline = (rec.originalDeadline || rec.deadline || '').trim();
  const todayIST = getTodayIST();
  const entry = `${todayIST} (IST): Extended deadline from ${originalDeadline || 'unspecified'} to ${cleanNewDeadline}${amendmentNote.trim() ? ` — ${amendmentNote.trim()}` : ''}`.slice(0, 240);
  const nextHistory = [...(rec.amendmentHistory || []), entry].slice(-15);
  const evalState = computeLifecycleState(
    {
      ...rec,
      originalDeadline,
      effectiveDeadline: cleanNewDeadline,
      deadline: cleanNewDeadline,
      deadlineExtended: true,
      verificationStatus: rec.verificationStatus === 'expired' || rec.verificationStatus === 'closed' ? 'amended' : rec.verificationStatus,
    },
    todayIST
  );

  try {
    await updateDoc(doc(db, 'recruitments', rec.id), {
      originalDeadline,
      effectiveDeadline: cleanNewDeadline,
      deadline: cleanNewDeadline,
      deadlineExtended: true,
      amendmentNote: amendmentNote.trim().slice(0, 400),
      amendmentHistory: nextHistory,
      verificationStatus: evalState.computedStatus,
      archivedAt: evalState.isArchived ? new Date().toISOString().slice(0, 40) : '',
      lastVerifiedAt: new Date().toISOString().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(
      actorUid,
      actorEmail,
      'EXTEND_DEADLINE',
      'recruitments',
      rec.id,
      `Extended ${rec.title} deadline to ${cleanNewDeadline} (${evalState.computedStatus})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function mirrorUpstreamToFirestore(
  items: Recruitment[],
  actorUid: string,
  actorEmail: string
): Promise<{ saved: number; skippedNewerLocal: number }> {
  const existingSnap = await getDocs(query(collection(db, 'recruitments'), limit(500)));
  const existingMap = new Map<string, Recruitment>();
  for (const d of existingSnap.docs) {
    existingMap.set(d.id, d.data() as Recruitment);
  }

  let saved = 0;
  let skippedNewerLocal = 0;
  const toWrite: Recruitment[] = [];

  for (const rec of items) {
    const id = sanitizeId(rec.id);
    const local = existingMap.get(id);
    if (local && local.deadlineExtended && !rec.deadlineExtended) {
      skippedNewerLocal += 1;
      continue;
    }
    if (local && local.checksum && rec.checksum && local.checksum === rec.checksum && local.verificationStatus === rec.verificationStatus) {
      skippedNewerLocal += 1;
      continue;
    }
    toWrite.push({ ...rec, id, createdBy: local?.createdBy || actorUid });
  }

  const chunkSize = 200;
  for (let i = 0; i < toWrite.length; i += chunkSize) {
    const chunk = toWrite.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const r of chunk) {
      const ref = doc(db, 'recruitments', r.id);
      const local = existingMap.get(r.id);
      const docData: Record<string, unknown> = {
        id: r.id,
        orgName: (r.orgName || 'Official Authority').slice(0, 160),
        title: (r.title || 'Recruitment Notice').slice(0, 200),
        postName: (r.postName || r.title || '').slice(0, 160),
        category: (r.category || 'Central Government').slice(0, 60),
        jurisdiction: r.jurisdiction === 'state' ? 'state' : 'central',
        state: (r.state || 'All India').slice(0, 80),
        vacancies: Math.max(0, Math.min(500000, Math.round(r.vacancies || 0))),
        vacanciesText: (r.vacanciesText || '').slice(0, 80),
        minQualification: (r.minQualification || '').slice(0, 80),
        qualificationDetail: (r.qualificationDetail || '').slice(0, 400),
        streams: (r.streams || []).slice(0, 15),
        salaryLabel: (r.salaryLabel || '').slice(0, 160),
        startDate: (r.startDate || '').slice(0, 30),
        deadline: (r.deadline || '').slice(0, 30),
        originalDeadline: (r.originalDeadline || r.deadline || '').slice(0, 30),
        effectiveDeadline: (r.effectiveDeadline || r.deadline || '').slice(0, 30),
        deadlineExtended: Boolean(r.deadlineExtended),
        examDate: (r.examDate || '').slice(0, 80),
        summary: (r.summary || '').slice(0, 1500),
        department: (r.department || '').slice(0, 120),
        sector: (r.sector || 'government').slice(0, 40),
        subCategory: (r.subCategory || '').slice(0, 80),
        locationText: (r.locationText || '').slice(0, 120),
        workMode: (r.workMode || '').slice(0, 40),
        sourceName: (r.sourceName || '').slice(0, 160),
        sourceUrl: (r.sourceUrl || '').slice(0, 500),
        officialPageUrl: (r.officialPageUrl || 'https://govcareer.onrender.com').slice(0, 500),
        officialPdfUrl: (r.officialPdfUrl || '').slice(0, 500),
        officialApplyUrl: (r.officialApplyUrl || '').slice(0, 500),
        verificationStatus: r.verificationStatus,
        sourceNote: (r.sourceNote || '').slice(0, 500),
        sourceStatus: r.sourceStatus || 'monitoring',
        lastVerifiedAt: (r.lastVerifiedAt || new Date().toISOString()).slice(0, 40),
        archivedAt: (r.archivedAt || '').slice(0, 40),
        amendmentNote: (r.amendmentNote || '').slice(0, 400),
        amendmentHistory: (r.amendmentHistory || []).slice(-15),
        checksum: (r.checksum || '').slice(0, 80),
        isVerified: Boolean(r.isVerified),
        upstreamOrigin: true,
        upstreamUpdatedAt: (r.upstreamUpdatedAt || '').slice(0, 40),
        extractedByAI: false,
        createdBy: local?.createdBy || actorUid,
        updatedAt: serverTimestamp(),
      };
      if (local) {
        batch.update(ref, docData);
      } else {
        batch.set(ref, { ...docData, createdAt: serverTimestamp() });
      }
      saved += 1;
    }
    await batch.commit();
  }

  await logAdminAction(
    actorUid,
    actorEmail,
    'MIRROR_UPSTREAM_FIRESTORE',
    'recruitments',
    `sync-${getTodayIST()}`,
    `Mirrored ${saved} upstream record(s) to Firestore (${skippedNewerLocal} unchanged or newer local preserved).`
  );
  return { saved, skippedNewerLocal };
}

export async function upsertExamEvent(
  event: Omit<ExamEvent, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actorEmail: string
): Promise<void> {
  const id = sanitizeId(event.id || `ev-${event.orgName}-${Date.now()}`);
  const path = `examEvents/${id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'examEvents', id), {
        ...event,
        id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { createdBy: _c, id: _i, ...rest } = event;
      await updateDoc(doc(db, 'examEvents', id), {
        ...rest,
        updatedAt: serverTimestamp(),
      });
    }
    await logAdminAction(
      event.createdBy,
      actorEmail,
      isNew ? 'CREATE_EXAM_EVENT' : 'UPDATE_EXAM_EVENT',
      'examEvents',
      id,
      `${isNew ? 'Added' : 'Updated'} ${event.type}: ${event.title}`
    );
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteRecruitmentAdmin(id: string, actorUid: string, actorEmail: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'recruitments', id));
    await logAdminAction(actorUid, actorEmail, 'DELETE_RECRUITMENT', 'recruitments', id, `Removed recruitment ${id}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `recruitments/${id}`);
  }
}

export async function updateSourceHealth(
  sourceId: string,
  patch: Pick<OfficialSource, 'healthStatus' | 'notes' | 'failureCount'>,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sources', sourceId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(
      actorUid,
      actorEmail,
      'CHECK_SOURCE',
      'sources',
      sourceId,
      `Updated source status to ${patch.healthStatus}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sources/${sourceId}`);
  }
}
