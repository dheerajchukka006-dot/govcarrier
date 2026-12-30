import React, { useState } from 'react';
import { CheckCircle2, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AuthPageProps {
  onSuccess: () => void;
}

type AuthMode = 'signin' | 'signup' | 'reset';

export const AuthPage: React.FC<AuthPageProps> = ({ onSuccess }) => {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    authError,
    signOutError,
    logoutNotice,
    clearNotices,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [localSuccess, setLocalSuccess] = useState('');

  const handleGoogle = async () => {
    setLoading(true);
    setLocalSuccess('');
    clearNotices();
    try {
      await signInWithGoogle();
      onSuccess();
    } catch {
      // authError surfaced below
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLocalSuccess('');
    clearNotices();
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        onSuccess();
      } else if (mode === 'signup') {
        const res = await signUpWithEmail(email, password, displayName);
        if (res.verificationSent) {
          setLocalSuccess(
            'Account created. A verification email has been sent — please verify your email to unlock full account access.'
          );
        }
        onSuccess();
      } else {
        await sendPasswordReset(email);
        setLocalSuccess('Password reset instructions have been sent to your email address.');
      }
    } catch {
      // authError surfaced below
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] lavender-atmosphere flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl rounded-3xl overflow-hidden bg-white shadow-2xl shadow-[#7050D8]/12 border border-[#D9C8FF] grid grid-cols-1 lg:grid-cols-12">
        {/* Left Visual Split */}
        <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-[580px] bg-[#211B35] overflow-hidden flex flex-col justify-between p-8 text-white">
          <img
            src="/src/assets/images/auth_institutional_glass_1798553502566.jpg"
            alt="Modern institutional frosted glass architecture bathed in lavender light"
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#211B35]/90 via-[#211B35]/40 to-[#7050D8]/25" />

          <div className="relative flex items-center gap-2.5">
            <img src="/icon.svg" alt="GovCareer" className="w-8 h-8 rounded-xl shadow-md" />
            <span className="font-display text-lg font-bold tracking-tight">GovCareer</span>
          </div>

          <div className="relative space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
              Your personal workspace for India’s public-sector careers.
            </h2>
            <ul className="space-y-2.5 text-sm text-white/90">
              {[
                'Sync saved opportunities and deadlines across devices',
                'Store voluntary eligibility profile for instant matching',
                'Track confirmed application stages and exam reminders',
                'Save AI preparation mock test scores securely',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D9C8FF] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
          <div className="max-w-sm w-full mx-auto space-y-5">
            <div>
              <p className="text-xs font-semibold text-[#7050D8]">Candidate & Admin Access</p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#211B35]">
                {mode === 'signin'
                  ? 'Sign in to GovCareer'
                  : mode === 'signup'
                    ? 'Create your account'
                    : 'Reset password'}
              </h1>
              <p className="mt-1.5 text-xs text-[#77718B] leading-relaxed">
                Continue with your Google account or Email/Password to access your workspace.
              </p>
            </div>

            {logoutNotice && (
              <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] p-3 text-xs font-semibold text-[#15803D] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {logoutNotice}
              </div>
            )}
            {localSuccess && (
              <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] p-3 text-xs font-semibold text-[#15803D] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {localSuccess}
              </div>
            )}
            {(authError || signOutError) && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#B91C1C] leading-relaxed">
                {authError || signOutError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="w-full h-11 rounded-xl cta-violet text-white font-semibold text-sm flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <span className="w-5 h-5 rounded-full bg-white text-[#211B35] font-bold text-xs flex items-center justify-center">
                G
              </span>
              {loading ? 'Connecting…' : 'Continue with Google'}
            </button>

            <div className="relative flex items-center">
              <div className="flex-1 border-t border-[#7050D8]/12" />
              <span className="px-3 text-[11px] font-medium text-[#77718B]">or use email</span>
              <div className="flex-1 border-t border-[#7050D8]/12" />
            </div>

            <div className="flex rounded-xl bg-[#F3EEFF] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setLocalSuccess('');
                  clearNotices();
                }}
                className={`flex-1 py-1.5 rounded-lg cursor-pointer ${
                  mode === 'signin' ? 'bg-white text-[#7050D8] shadow-sm' : 'text-[#77718B]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setLocalSuccess('');
                  clearNotices();
                }}
                className={`flex-1 py-1.5 rounded-lg cursor-pointer ${
                  mode === 'signup' ? 'bg-white text-[#7050D8] shadow-sm' : 'text-[#77718B]'
                }`}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#211B35] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/18 text-xs text-[#211B35] focus:outline-none focus:border-[#7050D8]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-[#211B35] mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/18 text-xs text-[#211B35] focus:outline-none focus:border-[#7050D8]"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#211B35] mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                    className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/18 text-xs text-[#211B35] focus:outline-none focus:border-[#7050D8]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 rounded-xl bg-[#211B35] hover:bg-[#31284D] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                {mode === 'signin'
                  ? 'Sign In with Email'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
              </button>

              <div className="text-right">
                {mode === 'signin' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setLocalSuccess('');
                      clearNotices();
                    }}
                    className="text-[11px] font-semibold text-[#7050D8] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                ) : mode === 'reset' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setLocalSuccess('');
                      clearNotices();
                    }}
                    className="text-[11px] font-semibold text-[#7050D8] hover:underline cursor-pointer"
                  >
                    Back to sign in
                  </button>
                ) : null}
              </div>
            </form>

            <div className="pt-3 border-t border-[#7050D8]/12 flex items-start gap-2.5 text-[11px] text-[#77718B] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#7050D8] shrink-0 mt-0.5" />
              <span>
                Your profile details are protected by strict user-scoped access rules. Admin access is strictly restricted to verified allowlisted administrator accounts.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
