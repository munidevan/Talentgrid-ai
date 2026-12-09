import React from 'react';
import { CandidateStatus } from '../types';

const STATUS_MAP: Record<CandidateStatus, { label: string; classes: string }> = {
  pending_review: {
    label: 'Pending Review',
    classes: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  in_review: {
    label: 'In Review',
    classes: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  shortlisted: {
    label: 'Shortlisted',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  },
  hired: {
    label: 'Hired',
    classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  },
};

export const StatusBadge: React.FC<{ status?: CandidateStatus | string }> = ({ status = 'pending_review' }) => {
  const cfg = STATUS_MAP[status as CandidateStatus] || STATUS_MAP.pending_review;
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
};

export const ScoreBadge: React.FC<{ score: number }> = ({ score }) => {
  const color =
    score >= 80
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
      : score >= 60
      ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
      : score >= 40
      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  return (
    <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${color}`}>
      {score.toFixed(1)}%
    </span>
  );
};
