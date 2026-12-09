import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Search, Star } from 'lucide-react';
import { api } from '../lib/api';
import { ScoreBadge, StatusBadge } from '../components/StatusBadge';
import { Candidate } from '../types';

export const ShortlistedPage: React.FC = () => {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadShortlisted = async () => {
    setLoading(true);
    try {
      const res = await api.listCandidates({ status_filter: 'shortlisted', search });
      setCandidates(res.candidates || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShortlisted();
  }, []);

  const handleStatusUpdate = async (candidateId: string, action: string) => {
    try {
      await api.recordDecision(candidateId, { action });
      await loadShortlisted();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">Shortlisted Candidates</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Candidates approved by HR for interviews and next hiring stages.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadShortlisted();
          }}
          className="flex gap-2"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shortlisted..."
              className="enterprise-input pl-9"
            />
          </div>
          <button type="submit" className="btn-secondary">
            Search
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="enterprise-card h-48 animate-pulse" />
      ) : candidates.length === 0 ? (
        <div className="enterprise-card p-12 text-center">
          <Star className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 text-base font-semibold">No shortlisted candidates yet</h3>
          <p className="mt-1 text-sm text-slate-500">
            Review candidate rankings and click Shortlist on top matches to populate this list.
          </p>
          <Link to="/upload" className="btn-primary mt-4">
            Upload Resume & Search Job
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {candidates.map((c) => (
            <div key={c.id} className="enterprise-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      to={`/candidates/${c.id}`}
                      className="text-lg font-semibold text-navy-900 hover:text-blue-600 dark:text-white"
                    >
                      {c.full_name}
                    </Link>
                    <p className="text-xs text-slate-500">{c.email || 'Email not mentioned'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.best_ranking && <ScoreBadge score={c.best_ranking.match_score} />}
                    <StatusBadge status={c.hr_status} />
                  </div>
                </div>
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{c.summary}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.technical_skills.slice(0, 8).map((sk) => (
                    <span key={sk} className="rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
                      {sk}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex gap-2">
                  <button
                    onClick={() => handleStatusUpdate(c.id, 'hire')}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Mark Hired
                  </button>
                  <button
                    onClick={() => handleStatusUpdate(c.id, 'mark_for_review')}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Move to Review
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => api.downloadResume(c.resume_id, `${c.full_name}.pdf`)}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <Link to={`/candidates/${c.id}`} className="btn-primary px-3 py-1.5 text-xs">
                    Profile
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
