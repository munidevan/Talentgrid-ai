import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Link2, Lock, Mail, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const CandidateLoginPage: React.FC = () => {
  const { login, loginWithInvite } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialCode = searchParams.get('code') || '';
  const [tab, setTab] = useState<'credentials' | 'invite'>(initialCode ? 'invite' : 'credentials');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialCode);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password, 'candidate');
      navigate('/candidate/home');
    } catch (err: any) {
      setError(err.message || 'Candidate authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginWithInvite(inviteCode, fullName || undefined, email || undefined);
      navigate('/candidate/home');
    } catch (err: any) {
      setError(err.message || 'Invalid invitation link or access code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="w-full max-w-md">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to role selection
        </Link>

        <div className="enterprise-card p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-navy-900 dark:text-white">Candidate Portal</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sign in or enter your HR interview invitation link / access code
              </p>
            </div>
          </div>

          {/* Auth Method Tabs */}
          <div className="mb-5 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => {
                setTab('credentials');
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'credentials'
                  ? 'bg-white text-navy-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Email &amp; Password
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('invite');
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'invite'
                  ? 'bg-white text-navy-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Invite Link / Code
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {tab === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <label htmlFor="cand-email" className="mb-1.5 block text-sm font-medium">
                  Candidate Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="cand-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="candidate@example.com"
                    className="enterprise-input pl-9"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="cand-password" className="text-sm font-medium">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="cand-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="enterprise-input pl-9"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {submitting ? 'Signing in...' : 'Sign in as Candidate'}
              </button>

              <p className="text-center text-xs text-slate-500">
                First time attending?{' '}
                <Link
                  to="/register?role=candidate"
                  className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Create candidate account
                </Link>
              </p>
            </form>
          ) : (
            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div>
                <label htmlFor="invite-code" className="mb-1.5 block text-sm font-medium">
                  Interview Invitation Link or Access Code
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="invite-code"
                    type="text"
                    required
                    minLength={4}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Paste invitation URL or code (e.g. DEMO-INVITE-2026)"
                    className="enterprise-input pl-9"
                  />
                </div>
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500">
                  <KeyRound className="h-3 w-3" />
                  Demo test access code:{' '}
                  <button
                    type="button"
                    onClick={() => setInviteCode('DEMO-INVITE-2026')}
                    className="font-mono font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    DEMO-INVITE-2026
                  </button>
                </p>
              </div>

              <div>
                <label htmlFor="invite-name" className="mb-1.5 block text-sm font-medium">
                  Your Name (optional)
                </label>
                <input
                  id="invite-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="enterprise-input"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {submitting ? 'Verifying Invitation...' : 'Access Assigned Interview'}
              </button>
            </form>
          )}

          <p className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500 dark:border-slate-800">
            Are you an HR recruiter?{' '}
            <Link to="/login/hr" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
              Go to HR Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
