import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Briefcase, MapPin, PlusCircle, Trash2, UploadCloud } from 'lucide-react';
import { api } from '../lib/api';
import { Job } from '../types';

export const JobsPage: React.FC = () => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadJobs = () => {
    setLoading(true);
    api
      .listJobs()
      .then((res) => setJobs(res.jobs || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const handleStatusChange = async (jobId: string, status: 'open' | 'paused' | 'closed') => {
    try {
      await api.updateJob(jobId, { status });
      setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status } : j)));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (jobId: string) => {
    if (!window.confirm('Delete this job and all its ranking records?')) return;
    try {
      await api.deleteJob(jobId);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">Job Management</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage open roles, required skills, and launch AI resume screening batches.
          </p>
        </div>
        <Link to="/jobs/new" className="btn-primary">
          <PlusCircle className="h-4 w-4" />
          Create New Job
        </Link>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="enterprise-card h-44 animate-pulse" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="enterprise-card flex flex-col items-center justify-center p-12 text-center">
          <Briefcase className="h-10 w-10 text-slate-400" />
          <h3 className="mt-4 text-base font-semibold text-navy-900 dark:text-white">No job roles yet</h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Choose from 11 predefined engineering & data templates or paste a custom job description.
          </p>
          <Link to="/jobs/new" className="btn-primary mt-5">
            <PlusCircle className="h-4 w-4" />
            Create Your First Job
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {jobs.map((job) => (
            <div key={job.id} className="enterprise-card flex flex-col justify-between p-6">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      {job.role_type === 'predefined' ? 'Predefined Template' : 'Custom JD'}
                    </span>
                    <h2 className="mt-2 text-lg font-semibold text-navy-900 dark:text-white">{job.title}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span>{job.department}</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {job.location}
                      </span>
                      <span>{job.required_experience_years}+ yrs exp</span>
                    </div>
                  </div>
                  <select
                    value={job.status}
                    onChange={(e) => handleStatusChange(job.id, e.target.value as any)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="open">Open</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {job.required_skills.slice(0, 7).map((sk) => (
                    <span
                      key={sk}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {sk}
                    </span>
                  ))}
                  {job.required_skills.length > 7 && (
                    <span className="text-xs text-slate-500">+{job.required_skills.length - 7} more</span>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    <strong className="text-navy-900 dark:text-white">{job.candidates_count || 0}</strong> ranked
                  </span>
                  <span>
                    <strong className="text-emerald-600 dark:text-emerald-400">{job.shortlisted_count || 0}</strong>{' '}
                    shortlisted
                  </span>
                  <span>
                    Avg <strong className="text-navy-900 dark:text-white">{job.average_score || 0}%</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Link to={`/upload?jobId=${job.id}`} className="btn-secondary px-3 py-1.5 text-xs">
                    <UploadCloud className="h-3.5 w-3.5" />
                    Screen Resumes
                  </Link>
                  <Link to={`/rankings/${job.id}`} className="btn-primary px-3 py-1.5 text-xs">
                    <Award className="h-3.5 w-3.5" />
                    Rankings
                  </Link>
                  <button
                    onClick={() => handleDelete(job.id)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:hover:text-rose-400"
                    title="Delete job"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
