import React, { useEffect, useState } from 'react';
import { Save, Shield } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ScoringWeights } from '../types';

export const CompanySettingsPage: React.FC = () => {
  const { refreshAuth } = useAuth();
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [size, setSize] = useState('11-50');
  const [website, setWebsite] = useState('');
  const [location, setLocation] = useState('');
  const [retentionDays, setRetentionDays] = useState(365);
  const [blindMode, setBlindMode] = useState(false);
  const [weights, setWeights] = useState<ScoringWeights>({
    technical_skills: 35,
    relevant_experience: 25,
    project_experience: 20,
    education_requirements: 10,
    job_description_relevance: 10,
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getCompany()
      .then((c) => {
        setName(c.name || '');
        setIndustry(c.industry || '');
        setSize(c.size || '11-50');
        setWebsite(c.website || '');
        setLocation(c.location || '');
        setRetentionDays(c.retention_days || 365);
        setBlindMode(Boolean(c.blind_screening_mode));
        if (c.default_weights) setWeights(c.default_weights);
      })
      .catch((err) => setError(err.message));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await api.updateCompany({
        name,
        industry,
        size,
        website,
        location,
        retention_days: Number(retentionDays),
        blind_screening_mode: blindMode,
        default_weights: weights,
      });
      await refreshAuth();
      setMessage('Company settings saved successfully.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">Company Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure organization profile, privacy controls, data retention, and default AI scoring weights.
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

      <form onSubmit={handleSave} className="space-y-6">
        <div className="enterprise-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Organization Profile</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Company Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="enterprise-input" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Industry</label>
              <input type="text" value={industry} onChange={(e) => setIndustry(e.target.value)} className="enterprise-input" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Company Size</label>
              <select value={size} onChange={(e) => setSize(e.target.value)} className="enterprise-input">
                <option value="1-10">1-10 employees</option>
                <option value="11-50">11-50 employees</option>
                <option value="51-200">51-200 employees</option>
                <option value="201-1000">201-1000 employees</option>
                <option value="1000+">1000+ employees</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Headquarters Location</label>
              <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className="enterprise-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium">Website</label>
              <input type="text" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://company.com" className="enterprise-input" />
            </div>
          </div>
        </div>

        <div className="enterprise-card space-y-4 p-6">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-semibold">Privacy, Fairness & Data Retention</h2>
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <input
              type="checkbox"
              checked={blindMode}
              onChange={(e) => setBlindMode(e.target.checked)}
              className="mt-1 h-4 w-4 rounded accent-blue-600"
            />
            <div>
              <p className="text-sm font-medium">Enable Blind Screening Mode</p>
              <p className="text-xs text-slate-500">
                Redacts candidate names and emails in the ranking dashboard to reduce unconscious bias during initial review.
              </p>
            </div>
          </label>

          <div>
            <label className="mb-1 block text-sm font-medium">Resume Data Retention Policy (Days)</label>
            <input
              type="number"
              min={7}
              max={3650}
              value={retentionDays}
              onChange={(e) => setRetentionDays(Number(e.target.value))}
              className="enterprise-input max-w-xs"
            />
          </div>
        </div>

        <div className="enterprise-card space-y-4 p-6">
          <h2 className="text-base font-semibold">Default Ranking Weights (%)</h2>
          <div className="grid gap-3 sm:grid-cols-5">
            {(
              [
                ['technical_skills', 'Skills'],
                ['relevant_experience', 'Experience'],
                ['project_experience', 'Projects'],
                ['education_requirements', 'Education'],
                ['job_description_relevance', 'JD Relevance'],
              ] as const
            ).map(([k, label]) => (
              <div key={k}>
                <label className="mb-1 block text-xs font-medium">{label}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[k]}
                  onChange={(e) => setWeights((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                  className="enterprise-input"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
