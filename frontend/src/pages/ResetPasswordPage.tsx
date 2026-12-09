import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Lock } from 'lucide-react';
import { api } from '../lib/api';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.resetPassword({
        token: token || undefined,
        email: email.trim().toLowerCase() || undefined,
        new_password: newPassword,
      });
      setSuccessMsg(res.message);
    } catch (err: any) {
      setError(err.message || 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="w-full max-w-md">
        <Link
          to="/forgot-password"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to forgot password
        </Link>

        <div className="enterprise-card p-8">
          {successMsg ? (
            <div className="py-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="mt-4 text-xl font-bold text-navy-900 dark:text-white">Password Reset Complete</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{successMsg}</p>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                <Link to="/login/hr" className="btn-primary">
                  HR Login
                </Link>
                <Link to="/login/candidate" className="btn-secondary">
                  Candidate Login
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy-800 text-white dark:bg-blue-600">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-navy-900 dark:text-white">Create New Password</h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Enter your new password below
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="rp-email" className="mb-1.5 block text-sm font-medium">
                    Email Address
                  </label>
                  <input
                    id="rp-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="enterprise-input"
                  />
                </div>

                <div>
                  <label htmlFor="rp-password" className="mb-1.5 block text-sm font-medium">
                    New Password (min 6 chars)
                  </label>
                  <input
                    id="rp-password"
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="enterprise-input"
                  />
                </div>

                <div>
                  <label htmlFor="rp-confirm" className="mb-1.5 block text-sm font-medium">
                    Confirm New Password
                  </label>
                  <input
                    id="rp-confirm"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="enterprise-input"
                  />
                </div>

                <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                  {submitting ? 'Updating Password...' : 'Update Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
