import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Sparkles, Wand2 } from 'lucide-react';
import { api } from '../lib/api';
import { PredefinedRole } from '../types';

export const CreateJobPage: React.FC = () => {
  const navigate = useNavigate();

  const [mode, setMode] = useState<'predefined' | 'custom'>('predefined');
  const [roles, setRoles] = useState<PredefinedRole[]>([]);
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>('');

  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [location, setLocation] = useState('Remote / Hybrid');
  const [employmentType, setEmploymentType] = useState('Full-time');
  const [description, setDescription] = useState('');
  const [requiredSkillsText, setRequiredSkillsText] = useState('');
  const [optionalSkillsText, setOptionalSkillsText] = useState('');
  const [expYears, setExpYears] = useState<number>(2);
  const [eduReqsText, setEduReqsText] = useState("Bachelor's degree in Computer Science or related field");
  const [responsibilitiesText, setResponsibilitiesText] = useState('');

  const [extracting, setExtracting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getPredefinedRoles()
      .then((res) => {
        const list = res.roles || [];
        setRoles(list);
        if (list.length > 0) {
          applyRoleTemplate(list[0]);
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  const applyRoleTemplate = (role: PredefinedRole) => {
    setSelectedRoleKey(role.key);
    setTitle(role.title);
    setDepartment(role.department);
    setDescription(role.description);
    setRequiredSkillsText(role.required_skills.join(', '));
    setOptionalSkillsText(role.optional_skills.join(', '));
    setExpYears(role.required_experience_years);
    setEduReqsText(role.education_requirements.join('\n'));
    setResponsibilitiesText(role.responsibilities.join('\n'));
  };

  const handleExtractFromJD = async () => {
    if (description.trim().length < 10) {
      setError('Enter a job description (at least 10 characters) before running NLP extraction.');
      return;
    }
    setError(null);
    setExtracting(true);
    try {
      const res = await api.extractJobRequirements({ title, description });
      setRequiredSkillsText(res.required_skills.join(', '));
      setOptionalSkillsText(res.optional_skills.join(', '));
      setExpYears(res.required_experience_years);
      setEduReqsText(res.education_requirements.join('\n'));
      setResponsibilitiesText(res.responsibilities.join('\n'));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExtracting(false);
    }
  };

  const splitCsv = (text: string) =>
    text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const splitLines = (text: string) =>
    text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await api.createJob({
        title,
        role_type: mode,
        predefined_role_key: mode === 'predefined' ? selectedRoleKey : null,
        department,
        location,
        employment_type: employmentType,
        description,
        required_skills: splitCsv(requiredSkillsText),
        optional_skills: splitCsv(optionalSkillsText),
        required_experience_years: Number(expYears) || 0,
        education_requirements: splitLines(eduReqsText),
        responsibilities: splitLines(responsibilitiesText),
      });
      navigate(`/upload?jobId=${created.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create job');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">Create Job Opening</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Select one of 11 predefined role templates or enter a custom JD and auto-extract requirements using NLP.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => {
            setMode('predefined');
            const found = roles.find((r) => r.key === selectedRoleKey) || roles[0];
            if (found) applyRoleTemplate(found);
          }}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
            mode === 'predefined'
              ? 'bg-navy-800 text-white dark:bg-blue-600'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          Predefined Job Roles ({roles.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('custom');
            setTitle('');
            setDescription('');
            setRequiredSkillsText('');
            setOptionalSkillsText('');
            setResponsibilitiesText('');
          }}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
            mode === 'custom'
              ? 'bg-navy-800 text-white dark:bg-blue-600'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          Custom Job Description
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {mode === 'predefined' && (
        <div className="enterprise-card p-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Select a Predefined Role Template
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {roles.map((r) => {
              const active = r.key === selectedRoleKey;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => applyRoleTemplate(r)}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span>{r.title}</span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="enterprise-card space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Job Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Senior AI Engineer"
              className="enterprise-input"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="enterprise-input"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Location</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="enterprise-input"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Minimum Experience (Years)</label>
            <input
              type="number"
              min={0}
              max={40}
              step={0.5}
              value={expYears}
              onChange={(e) => setExpYears(Number(e.target.value))}
              className="enterprise-input"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-sm font-medium">Job Description</label>
            <button
              type="button"
              onClick={handleExtractFromJD}
              disabled={extracting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {extracting ? 'Extracting with NLP...' : 'Auto-Extract Requirements (NLP)'}
            </button>
          </div>
          <textarea
            rows={5}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Paste full job description, required stack, experience, and responsibilities..."
            className="enterprise-input"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Required Technical Skills (comma-separated)</label>
            <textarea
              rows={3}
              value={requiredSkillsText}
              onChange={(e) => setRequiredSkillsText(e.target.value)}
              placeholder="Python, FastAPI, React, TypeScript, MongoDB"
              className="enterprise-input"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Optional / Nice-to-Have Skills</label>
            <textarea
              rows={3}
              value={optionalSkillsText}
              onChange={(e) => setOptionalSkillsText(e.target.value)}
              placeholder="Docker, Redis, Kubernetes"
              className="enterprise-input"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">Educational Qualifications (one per line)</label>
            <textarea
              rows={3}
              value={eduReqsText}
              onChange={(e) => setEduReqsText(e.target.value)}
              className="enterprise-input"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">Key Responsibilities (one per line)</label>
            <textarea
              rows={3}
              value={responsibilitiesText}
              onChange={(e) => setResponsibilitiesText(e.target.value)}
              className="enterprise-input"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={() => navigate('/jobs')} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-primary">
            <Sparkles className="h-4 w-4" />
            {submitting ? 'Creating Job...' : 'Create Job & Upload Resumes'}
          </button>
        </div>
      </form>
    </div>
  );
};
