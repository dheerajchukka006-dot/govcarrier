import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  computeProfileCompletion,
  isSuperAdminEmail,
  parseUserAgentSummary,
  ROLE_PERMISSION_MATRIX,
} from '../lib/adminConfig';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import type { SecurityEventType, UserProfile, UserRole } from '../types/govcareer';

type AdminPermissions = (typeof ROLE_PERMISSION_MATRIX)['super_admin'];

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  adminRole: UserRole;
  adminPermissions: AdminPermissions;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  authError: string | null;
  signOutError: string | null;
  signingOut: boolean;
  logoutNotice: string | null;
  clearNotices: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<{ verificationSent: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  signOut: () => Promise<boolean>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address. Please sign in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console → Authentication → Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Please allow popups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase Authentication. Check your connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled by an administrator.';
    default:
      return err instanceof Error && err.message ? err.message : fallback;
  }
}

function getProviderId(firebaseUser: User): 'google.com' | 'password' | 'other' {
  const providerRaw = firebaseUser.providerData?.[0]?.providerId || '';
  if (providerRaw === 'password') return 'password';
  if (providerRaw === 'google.com') return 'google.com';
  return firebaseUser.email?.endsWith('@gmail.com') && !providerRaw ? 'google.com' : 'other';
}

function clearUserClientCaches(): void {
  try {
    if (typeof window !== 'undefined') {
      const sessionKeysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (key && /govcareer_(user|admin|auth|saved|apps|profile)/i.test(key)) {
          sessionKeysToRemove.push(key);
        }
      }
      sessionKeysToRemove.forEach((k) => window.sessionStorage.removeItem(k));

      const localKeysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && /govcareer_(user|admin|auth|saved|apps|profile|token)/i.test(key)) {
          localKeysToRemove.push(key);
        }
      }
      localKeysToRemove.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts
  }
}

function recordClientSecurityEventNonBlocking(
  firebaseUser: User,
  eventType: Extract<
    SecurityEventType,
    'login_success' | 'logout' | 'session_created' | 'session_expired' | 'email_verified'
  >,
  summary: string
): void {
  try {
    if (!firebaseUser.emailVerified) return;
    const id = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ua = parseUserAgentSummary(typeof navigator !== 'undefined' ? navigator.userAgent : '');
    const tz =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown'
        : 'Unknown';
    const authProvider = getProviderId(firebaseUser);

    void setDoc(doc(db, 'securityEvents', id), {
      id,
      userId: firebaseUser.uid,
      userEmail: (firebaseUser.email || '').slice(0, 180),
      eventType,
      authProvider,
      browserFamily: ua.browserFamily.slice(0, 40),
      os: ua.os.slice(0, 40),
      deviceCategory: ua.deviceCategory.slice(0, 20),
      approxRegion: tz.slice(0, 80),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    }).catch(() => undefined);
  } catch {
    // Non-fatal telemetry failure must never block sign-in or sign-out
  }
}

function postTelemetryNonBlocking(payload: {
  eventType: 'login_failed' | 'password_reset_requested' | 'session_expired' | 'suspicious_activity';
  email?: string;
  authProvider: string;
  summary: string;
}): void {
  try {
    void fetch('/api/auth/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        approxRegion:
          typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Unknown',
      }),
    }).catch(() => undefined);
  } catch {
    // Ignore telemetry errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [serverRole, setServerRole] = useState<UserRole>('candidate');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);

  const authGenRef = useRef(0);
  const signingOutRef = useRef(false);

  useEffect(() => {
    void testConnection();
  }, []);

  const clearNotices = useCallback(() => {
    setAuthError(null);
    setSignOutError(null);
    setLogoutNotice(null);
  }, []);

  const verifyServerAdminRole = useCallback(async (firebaseUser: User): Promise<UserRole> => {
    if (!firebaseUser.emailVerified) return 'candidate';
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/me', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { role?: UserRole };
        if (
          data.role &&
          ['super_admin', 'admin', 'verifier', 'moderator', 'candidate'].includes(data.role)
        ) {
          return data.role;
        }
      }
    } catch {
      // Fallback strictly to verified Firestore check below
    }

    if (isSuperAdminEmail(firebaseUser.email, firebaseUser.emailVerified)) {
      return 'super_admin';
    }
    try {
      const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
      if (adminSnap.exists()) {
        const r = String(adminSnap.data().role || '');
        if (['admin', 'verifier', 'moderator'].includes(r)) {
          return r as UserRole;
        }
      }
    } catch {
      // Standard candidate
    }
    return 'candidate';
  }, []);

  const syncUserProfile = useCallback(
    async (firebaseUser: User, gen: number) => {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const bootstrapped = isSuperAdminEmail(firebaseUser.email, firebaseUser.emailVerified);
      const authProvider = getProviderId(firebaseUser);
      const nowIso = new Date().toISOString();

      try {
        const snap = await getDoc(userRef);
        if (gen !== authGenRef.current) return;

        if (snap.exists()) {
          const existingData = snap.data() as UserProfile;
          if (existingData.accountStatus === 'suspended' && !bootstrapped) {
            const reason = existingData.suspensionReason || 'Please contact GovCareer administration.';
            setAuthError(`This account is suspended. Reason: ${reason}`);
            setProfile(null);
            setServerRole('candidate');
            await firebaseSignOut(auth);
            return;
          }

          setProfile({
            ...existingData,
            emailVerified: Boolean(firebaseUser.emailVerified),
          });

          const patch: Record<string, unknown> = {
            lastLoginAt: firebaseUser.metadata?.lastSignInTime || nowIso,
            lastActivityAt: nowIso,
            emailVerified: Boolean(firebaseUser.emailVerified),
            profileCompletion: computeProfileCompletion(existingData),
            updatedAt: serverTimestamp(),
          };
          if (firebaseUser.photoURL && !existingData.photoURL) {
            patch.photoURL = firebaseUser.photoURL;
          }
          if (firebaseUser.displayName && !existingData.displayName) {
            patch.displayName = firebaseUser.displayName.slice(0, 120);
          }

          void updateDoc(userRef, patch).catch(() => undefined);
        } else if (firebaseUser.email) {
          const baseProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: (
              firebaseUser.displayName ||
              firebaseUser.email.split('@')[0] ||
              'Candidate'
            ).slice(0, 120),
            photoURL: (firebaseUser.photoURL || '').slice(0, 500),
            role: (bootstrapped ? 'super_admin' : 'candidate') as UserRole,
            nationality: 'Indian',
            state: 'All India',
            category: '' as const,
            highestQualification: '',
            stream: 'Any Stream',
            skills: [],
            preferredLocations: [],
            preferredCategories: [],
            notifyEmail: false,
            notifyInApp: true,
            authProvider,
            emailVerified: Boolean(firebaseUser.emailVerified),
            accountStatus: 'active' as const,
            lastLoginAt: firebaseUser.metadata?.lastSignInTime || nowIso,
            lastActivityAt: nowIso,
            creationSource:
              authProvider === 'password' ? 'web_email_password' : 'web_google_oauth',
            savedJobCount: 0,
            applicationCount: 0,
          };
          const newProfile = {
            ...baseProfile,
            profileCompletion: computeProfileCompletion(baseProfile),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          if (gen !== authGenRef.current) return;
          const created = await getDoc(userRef);
          if (gen !== authGenRef.current) return;
          if (created.exists()) {
            setProfile(created.data() as UserProfile);
          } else {
            setProfile({ ...baseProfile, profileCompletion: computeProfileCompletion(baseProfile) });
          }
        }

        const verifiedRole = await verifyServerAdminRole(firebaseUser);
        if (gen !== authGenRef.current) return;
        setServerRole(verifiedRole);
        recordClientSecurityEventNonBlocking(
          firebaseUser,
          'login_success',
          `Verified ${authProvider} sign-in completed for ${firebaseUser.email}`
        );
      } catch (error) {
        if (gen !== authGenRef.current) return;
        handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    },
    [verifyServerAdminRole]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const gen = ++authGenRef.current;

      if (!firebaseUser) {
        setUser(null);
        setProfile(null);
        setServerRole('candidate');
        setAuthReady(true);
        return;
      }

      setUser(firebaseUser);
      setLogoutNotice(null);
      setSignOutError(null);
      setAuthError(null);

      try {
        await syncUserProfile(firebaseUser, gen);
      } catch (err) {
        console.error('Profile sync error:', err);
      } finally {
        if (gen === authGenRef.current) {
          setAuthReady(true);
        }
      }
    });
    return () => {
      authGenRef.current += 1;
      unsubscribe();
    };
  }, [syncUserProfile]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setSignOutError(null);
    setLogoutNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = mapAuthError(err, 'Unable to complete Google sign-in.');
      setAuthError(message);
      postTelemetryNonBlocking({
        eventType: 'login_failed',
        authProvider: 'google.com',
        summary: `Google sign-in failed: ${message.slice(0, 180)}`,
      });
      throw err;
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setSignOutError(null);
    setLogoutNotice(null);
    const cleanEmail = email.trim();
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      const message = mapAuthError(err, 'Unable to sign in with email and password.');
      setAuthError(message);
      postTelemetryNonBlocking({
        eventType: 'login_failed',
        email: cleanEmail,
        authProvider: 'password',
        summary: `Email sign-in failed: ${message.slice(0, 180)}`,
      });
      throw err;
    }
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    displayName: string
  ): Promise<{ verificationSent: boolean }> => {
    setAuthError(null);
    setSignOutError(null);
    setLogoutNotice(null);
    const cleanEmail = email.trim();
    const cleanName = displayName.trim().slice(0, 120) || cleanEmail.split('@')[0] || 'Candidate';
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await firebaseUpdateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);

      // Ensure Firestore profile record exists right away (visible to Admins as Unverified)
      const nowIso = new Date().toISOString();
      const baseProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
        uid: cred.user.uid,
        email: cleanEmail,
        displayName: cleanName,
        photoURL: '',
        role: 'candidate',
        nationality: 'Indian',
        state: 'All India',
        category: '' as const,
        highestQualification: '',
        stream: 'Any Stream',
        skills: [],
        preferredLocations: [],
        preferredCategories: [],
        notifyEmail: false,
        notifyInApp: true,
        authProvider: 'password',
        emailVerified: false,
        accountStatus: 'active',
        lastLoginAt: cred.user.metadata?.lastSignInTime || nowIso,
        lastActivityAt: nowIso,
        creationSource: 'web_email_password',
        savedJobCount: 0,
        applicationCount: 0,
      };
      await setDoc(doc(db, 'users', cred.user.uid), {
        ...baseProfile,
        profileCompletion: computeProfileCompletion(baseProfile),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      let verificationSent = false;
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }

      return { verificationSent };
    } catch (err) {
      const message = mapAuthError(err, 'Unable to create account.');
      setAuthError(message);
      postTelemetryNonBlocking({
        eventType: 'login_failed',
        email: cleanEmail,
        authProvider: 'password',
        summary: `Email registration failed: ${message.slice(0, 180)}`,
      });
      throw err;
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      postTelemetryNonBlocking({
        eventType: 'password_reset_requested',
        email: cleanEmail,
        authProvider: 'password',
        summary: `Password reset email requested for ${cleanEmail}`,
      });
    } catch (err) {
      const message = mapAuthError(err, 'Unable to send password reset email.');
      setAuthError(message);
      throw err;
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      const message = mapAuthError(err, 'Unable to send verification email.');
      setAuthError(message);
      throw err;
    }
  };

  const signOut = useCallback(async (): Promise<boolean> => {
    if (signingOutRef.current) return false;
    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutError(null);

    const current = auth.currentUser;
    // Invalidate any in-flight profile/role async responses immediately
    authGenRef.current += 1;

    // Non-blocking audit/security event (MUST NOT stall logout if offline/slow!)
    if (current) {
      recordClientSecurityEventNonBlocking(
        current,
        'logout',
        `User signed out cleanly (${current.email || current.uid})`
      );
    }

    try {
      await firebaseSignOut(auth);
      clearUserClientCaches();
      setUser(null);
      setProfile(null);
      setServerRole('candidate');
      setAuthError(null);
      setLogoutNotice('You have been signed out securely.');
      return true;
    } catch (err) {
      const message = mapAuthError(
        err,
        'Unable to sign out right now. Please check your connection and try again.'
      );
      setSignOutError(message);
      return false;
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }, []);

  const updateProfile = async (patch: Partial<UserProfile>) => {
    if (!user) return;
    const nowIso = new Date().toISOString();
    const mergedForCompletion = { ...(profile || {}), ...patch };
    const allowed: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
      lastActivityAt: nowIso,
      profileCompletion: computeProfileCompletion(mergedForCompletion),
    };
    const allowedKeys: (keyof UserProfile)[] = [
      'displayName',
      'photoURL',
      'dob',
      'nationality',
      'state',
      'category',
      'highestQualification',
      'stream',
      'marksPercent',
      'experienceYears',
      'skills',
      'preferredLocations',
      'preferredCategories',
      'notifyEmail',
      'notifyInApp',
    ];
    for (const k of allowedKeys) {
      if (k in patch && patch[k] !== undefined) {
        allowed[k] = patch[k];
      }
    }
    try {
      await updateDoc(doc(db, 'users', user.uid), allowed);
      const refreshed = await getDoc(doc(db, 'users', user.uid));
      if (refreshed.exists()) {
        setProfile(refreshed.data() as UserProfile);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload().catch(() => undefined);
      const gen = ++authGenRef.current;
      setUser(auth.currentUser);
      await syncUserProfile(auth.currentUser, gen);
    }
  };

  const isSuperAdmin =
    isSuperAdminEmail(user?.email, user?.emailVerified) && serverRole === 'super_admin';
  const isAdmin =
    isSuperAdmin || serverRole === 'admin' || serverRole === 'verifier' || serverRole === 'moderator';
  const effectiveRole: UserRole = isSuperAdmin ? 'super_admin' : isAdmin ? serverRole : 'candidate';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        adminRole: effectiveRole,
        adminPermissions: ROLE_PERMISSION_MATRIX[effectiveRole],
        isAdmin,
        isSuperAdmin,
        authError,
        signOutError,
        signingOut,
        logoutNotice,
        clearNotices,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        signOut,
        updateProfile,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
