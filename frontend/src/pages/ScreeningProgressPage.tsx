import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, Award, CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { ScreeningBatch } from '../types';

export const ScreeningProgressPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialBatchId = searchParams.get('batchId');

  const [batches, setBatches] = useState<ScreeningBatch[]>([]);
  const [selectedBatch, setSelectedBatch] = useState<ScreeningBatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBatches = async () => {
    try {
      const res = await api.listBatches();
      const list: ScreeningBatch[] = res.batches || [];
      setBatches(list);
      if (initialBatchId) {
        const match = list.find((b) => b.id === initialBatchId);
        if (match) setSelectedBatch(match);
      } else if (!selectedBatch && list.length > 0) {
        setSelectedBatch(list[0]);
      } else if (selectedBatch) {
        const updated = list.find((b) => b.id === selectedBatch.id);
        if (updated) setSelectedBatch(updated);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBatches();
  }, [initialBatchId]);

  // Poll while any batch is queued or processing
  useEffect(() => {
    const active = batches.some((b) => b.status === 'queued' || b.status === 'processing');
    if (!active) return;
    const timer = setInterval(loadBatches, 1500);
    return () => clearInterval(timer);
  }, [batches]);

  const progressPct = selectedBatch
    ? Math.round(
        ((selectedBatch.processed_count + selectedBatch.failed_count) /
          Math.max(1, selectedBatch.total_count)) *
          100
      )
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">AI Screening Progress</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Monitor batch parsing, NLP extraction, and transparent candidate scoring in real time.
          </p>
        </div>
        <button onClick={loadBatches} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="enterprise-card h-56 animate-pulse" />
      ) : batches.length === 0 ? (
        <div className="enterprise-card p-10 text-center">
          <Activity className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-semibold">No screening batches yet</h3>
          <p className="mt-1 text-sm text-slate-500">Upload resumes and trigger AI screening to track progress here.</p>
          <Link to="/upload" className="btn-primary mt-4">
            Go to Bulk Upload
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Batch History List */}
          <div className="enterprise-card space-y-2 p-4">
            <h2 className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Screening Batches
            </h2>
            {batches.map((b) => (
              <button
                key={b.id}
                onClick={() => setSelectedBatch(b)}
                className={`w-full rounded-lg border p-3 text-left transition ${
                  selectedBatch?.id === b.id
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-navy-900 dark:text-white">{b.job_title}</span>
                  <span className="text-[11px] font-medium capitalize text-slate-500">{b.status}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {b.processed_count}/{b.total_count} processed • {new Date(b.created_at).toLocaleString()}
                </p>
              </button>
            ))}
          </div>

          {/* Selected Batch Details */}
          {selectedBatch && (
            <div className="enterprise-card space-y-5 p-6 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-navy-900 dark:text-white">{selectedBatch.job_title}</h2>
                  <p className="text-xs text-slate-500">Batch ID: {selectedBatch.id}</p>
                </div>
                <Link to={`/rankings/${selectedBatch.job_id}`} className="btn-primary">
                  <Award className="h-4 w-4" />
                  View Candidate Rankings
                </Link>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                  <span className="capitalize text-slate-600 dark:text-slate-300">Status: {selectedBatch.status}</span>
                  <span className="tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-xs text-slate-500">Total Resumes</p>
                  <p className="mt-1 text-lg font-bold">{selectedBatch.total_count}</p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">Analyzed</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300">
                    {selectedBatch.processed_count}
                  </p>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                  <p className="text-xs text-rose-700 dark:text-rose-300">Failed</p>
                  <p className="mt-1 text-lg font-bold text-rose-700 dark:text-rose-300">
                    {selectedBatch.failed_count}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Per-Resume Screening Results</h3>
                <div className="max-h-80 space-y-2 overflow-y-auto">
                  {(selectedBatch.items || []).length === 0 ? (
                    <div className="flex items-center gap-2 text-sm text-slate-500">
                      <Clock className="h-4 w-4 animate-spin" />
                      Processing resumes...
                    </div>
                  ) : (
                    selectedBatch.items.map((item, idx) => (
                      <div
                        key={`${item.resume_id}-${idx}`}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-800"
                      >
                        <div className="flex items-center gap-2.5">
                          {item.status === 'analyzed' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <XCircle className="h-4 w-4 text-rose-600" />
                          )}
                          <div>
                            <p className="font-medium text-navy-900 dark:text-white">
                              {item.candidate_name || item.filename || item.resume_id}
                            </p>
                            {item.error && <p className="text-xs text-rose-600">{item.error}</p>}
                          </div>
                        </div>
                        {item.match_score !== undefined && (
                          <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            {item.match_score.toFixed(1)}%
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
