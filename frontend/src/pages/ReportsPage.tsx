import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, ShieldCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { AuditLogEntry, DashboardData } from '../types';

export const ReportsPage: React.FC = () => {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getDashboard(), api.getAuditLogs()])
      .then(([dash, audit]) => {
        setDashboard(dash);
        setLogs(audit.audit_logs || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="enterprise-card h-64 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
          Reports, Analytics & Audit Logs
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Export job-wise ranking reports in Excel or PDF and review compliance audit trails.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {dashboard && (
        <>
          <div className="enterprise-card p-6">
            <h2 className="text-base font-semibold">Job-wise Average vs Top Match Score</h2>
            <div className="mt-4 h-72">
              {dashboard.job_stats.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  No job statistics available yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard.job_stats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                    <XAxis dataKey="title" tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="average_score" name="Avg Score %" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="top_score" name="Top Score %" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="enterprise-card overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 className="text-base font-semibold">Job-wise Report Exports</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-6 py-3">Job Title</th>
                    <th className="px-4 py-3">Ranked Candidates</th>
                    <th className="px-4 py-3">Shortlisted</th>
                    <th className="px-4 py-3">Avg Score</th>
                    <th className="px-4 py-3 text-right">Exports</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dashboard.job_stats.map((j) => (
                    <tr key={j.job_id}>
                      <td className="px-6 py-3.5 font-medium">{j.title}</td>
                      <td className="px-4 py-3.5 tabular-nums">{j.candidates_count}</td>
                      <td className="px-4 py-3.5 tabular-nums">{j.shortlisted_count}</td>
                      <td className="px-4 py-3.5 tabular-nums">{j.average_score}%</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex gap-2">
                          <button
                            onClick={() => api.exportExcel(j.job_id, j.title)}
                            className="btn-secondary px-3 py-1.5 text-xs"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                            Excel (.xlsx)
                          </button>
                          <button
                            onClick={() => api.exportPdf(j.job_id, j.title)}
                            className="btn-secondary px-3 py-1.5 text-xs"
                          >
                            <FileText className="h-3.5 w-3.5 text-rose-600" />
                            PDF (.pdf)
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Audit Logs */}
      <div className="enterprise-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <ShieldCheck className="h-4 w-4 text-blue-600" />
          <h2 className="text-base font-semibold">Compliance & Access Audit Logs</h2>
        </div>
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-800/50">
              <tr>
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-6 py-2.5 text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-medium">{l.actor_email}</td>
                  <td className="px-4 py-2.5">{l.action.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">
                    {l.resource_type}:{l.resource_id.slice(0, 8)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
