import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Moon, Save, Sun, UserCog } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export const UserProfilePage: React.FC = () => {
  const { user, refreshAuth, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [roleTitle, setRoleTitle] = useState(user?.role_title || 'HR Recruiter');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await api.updateMe({
        full_name: fullName,
        role_title: roleTitle,
        phone,
        theme_preference: theme,
      });
      await refreshAuth();
      setMessage('Profile updated successfully.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">User Profile</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your HR account details, appearance preference, and active session.
        </p>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="enterprise-card space-y-4 p-6">
        <div className="flex items-center gap-3 pb-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <UserCog className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-navy-900 dark:text-white">{user?.email}</p>
            <p className="text-xs text-slate-500">Auth Provider: {user?.auth_provider || 'local'}</p>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Full Name</label>
          <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="enterprise-input" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Job Title / Role</label>
          <input type="text" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} className="enterprise-input" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Phone (optional)</label>
          <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="enterprise-input" />
        </div>

        <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium">Interface Theme</p>
            <p className="text-xs text-slate-500">Current mode: {theme === 'dark' ? 'Dark' : 'Light'}</p>
          </div>
          <button type="button" onClick={toggleTheme} className="btn-secondary">
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            Switch to {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={handleLogout} className="btn-secondary text-rose-600 dark:text-rose-400">
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
};
