import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  Award,
  Briefcase,
  Clock,
  FileText,
  PlusCircle,
  Star,
  UploadCloud,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { DashboardData } from '../types';

export const DashboardPage: React.FC = () => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getDashboard()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="enterprise-card h-28 animate-pulse bg-slate-100 dark:bg-slate-900" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="enterprise-card border-rose-200 bg-rose-50 p-6 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
        {error || 'Unable to load dashboard metrics.'}
      </div>
    );
  }

  const cards = [
    { label: 'Total Resumes Uploaded', value: data.metrics.total_resumes, icon: FileText, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-400' },
    { label: 'Total Jobs Created', value: data.metrics.total_jobs, icon: Briefcase, color: 'text-navy-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300' },
    { label: 'Candidates Analyzed', value: data.metrics.candidates_analyzed, icon: Users, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-400' },
    { label: 'Shortlisted Candidates', value: data.metrics.shortlisted_candidates, icon: Star, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-400' },
    { label: 'Pending Analysis', value: data.metrics.pending_analysis, icon: Clock, color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-400' },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">HR Command Center</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time bulk screening pipeline, job analytics, and candidate shortlisting overview.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/jobs/new" className="btn-secondary">
            <PlusCircle className="h-4 w-4" />
            Create Job
          </Link>
          <Link to="/upload" className="btn-primary">
            <UploadCloud className="h-4 w-4" />
            Bulk Upload Resumes
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="enterprise-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{c.label}</span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${c.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tabular-nums text-navy-900 dark:text-white">{c.value}</p>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="enterprise-card p-6">
          <h2 className="text-base font-semibold text-navy-900 dark:text-white">Match Score Distribution</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Candidate relevance spread across all active job rankings
          </p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.score_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                <XAxis dataKey="range" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="enterprise-card p-6">
          <h2 className="text-base font-semibold text-navy-900 dark:text-white">Top Extracted Candidate Skills</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Most frequent technical skills identified across analyzed resumes
          </p>
          <div className="mt-4 h-64">
            {data.top_skills.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                Upload and analyze resumes to view skill distributions.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.top_skills} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis dataKey="skill" type="category" width={95} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0F172A" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Job-wise statistics & Recent activities */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="enterprise-card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-navy-900 dark:text-white">Job-wise Candidate Statistics</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Click any role to inspect ranked candidates</p>
            </div>
            <Link to="/jobs" className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
              View all jobs
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3">Role</th>
                  <th className="px-4 py-3">Candidates</th>
                  <th className="px-4 py-3">Shortlisted</th>
                  <th className="px-4 py-3">Avg Score</th>
                  <th className="px-4 py-3">Top Match</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.job_stats.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      No jobs created yet. Create a predefined or custom job to start ranking.
                    </td>
                  </tr>
                ) : (
                  data.job_stats.map((j) => (
                    <tr key={j.job_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-navy-900 dark:text-white">{j.title}</p>
                        <p className="text-xs text-slate-500">{j.department}</p>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">{j.candidates_count}</td>
                      <td className="px-4 py-3.5 tabular-nums text-emerald-600 dark:text-emerald-400">
                        {j.shortlisted_count}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">{j.average_score}%</td>
                      <td className="px-4 py-3.5 tabular-nums font-medium">{j.top_score}%</td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          to={`/rankings/${j.job_id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <Award className="h-3.5 w-3.5" />
                          Rankings
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="enterprise-card p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-navy-900 dark:text-white">Recent Activities</h2>
            <Activity className="h-4 w-4 text-slate-400" />
          </div>
          <div className="space-y-3">
            {data.recent_activities.length === 0 ? (
              <p className="text-sm text-slate-500">No recent audit events recorded yet.</p>
            ) : (
              data.recent_activities.slice(0, 8).map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <p className="text-xs font-semibold text-navy-900 dark:text-white">
                    {ev.action.replace(/_/g, ' ')}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {ev.actor_email} • {new Date(ev.created_at).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};
