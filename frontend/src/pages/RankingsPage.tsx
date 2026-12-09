import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Search,
  SlidersHorizontal,
  Star,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { ScoreBadge, StatusBadge } from '../components/StatusBadge';
import { Job, RankingItem, ScoringWeights } from '../types';

export const RankingsPage: React.FC = () => {
  const { jobId: paramJobId } = useParams();
  const navigate = useNavigate();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>(paramJobId || '');
  const [currentJob, setCurrentJob] = useState<Job | null>(null);
  const [rankings, setRankings] = useState<RankingItem[]>([]);
  const [blindMode, setBlindMode] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);

  const [showWeights, setShowWeights] = useState(false);
  const [weights, setWeights] = useState<ScoringWeights>({
    technical_skills: 35,
    relevant_experience: 25,
    project_experience: 20,
    education_requirements: 10,
    job_description_relevance: 10,
  });

  const [overrideTarget, setOverrideTarget] = useState<RankingItem | null>(null);
  const [overrideRankVal, setOverrideRankVal] = useState<number>(1);
  const [overrideReason, setOverrideReason] = useState('');

  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listJobs()
      .then((res) => {
        const list: Job[] = res.jobs || [];
        setJobs(list);
        if (!selectedJobId && list.length > 0) {
          setSelectedJobId(list[0].id);
        } else if (list.length === 0) {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const loadRankings = async (jid: string) => {
    if (!jid) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getJobRankings(jid, { status_filter: statusFilter, search });
      setCurrentJob(res.job);
      setRankings(res.rankings || []);
      setBlindMode(res.blind_screening_mode);
      if (res.job?.weights) setWeights(res.job.weights);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedJobId) {
      loadRankings(selectedJobId);
    }
  }, [selectedJobId, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedJobId) loadRankings(selectedJobId);
  };

  const handleRecalculate = async () => {
    if (!selectedJobId) return;
    setRecalculating(true);
    setError(null);
    try {
      await api.recalculateRankings(selectedJobId, weights);
      await loadRankings(selectedJobId);
      setShowWeights(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRecalculating(false);
    }
  };

  const handleQuickDecision = async (candidateId: string, action: 'shortlist' | 'mark_for_review' | 'reject') => {
    try {
      await api.recordDecision(candidateId, { action, job_id: selectedJobId });
      await loadRankings(selectedJobId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    try {
      await api.overrideRank(overrideTarget.id, overrideRankVal, overrideReason);
      setOverrideTarget(null);
      setOverrideReason('');
      await loadRankings(selectedJobId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleCompare = (cid: string) => {
    setSelectedCompareIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : prev.length < 6 ? [...prev, cid] : prev
    );
  };

  const weightsSum =
    weights.technical_skills +
    weights.relevant_experience +
    weights.project_experience +
    weights.education_requirements +
    weights.job_description_relevance;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
            Candidate Ranking Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Transparent AI rankings with skill gap vs unverified info separation. HR retains final authority.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="enterprise-input w-56"
          >
            {jobs.length === 0 && <option value="">No jobs found</option>}
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>

          <button onClick={() => setShowWeights((s) => !s)} className="btn-secondary">
            <SlidersHorizontal className="h-4 w-4" />
            Weights
          </button>

          {selectedJobId && (
            <>
              <button
                onClick={() => api.exportExcel(selectedJobId, currentJob?.title)}
                className="btn-secondary"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Excel
              </button>
              <button
                onClick={() => api.exportPdf(selectedJobId, currentJob?.title)}
                className="btn-secondary"
              >
                <FileText className="h-4 w-4 text-rose-600" />
                PDF
              </button>
            </>
          )}
        </div>
      </div>

      {blindMode && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300">
          Blind Screening Mode is enabled in Company Settings — candidate names and emails are anonymized.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Configurable Weights Drawer */}
      {showWeights && (
        <div className="enterprise-card space-y-4 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Configurable Scoring Weights</h2>
              <p className="text-xs text-slate-500">
                Adjust priority weights (automatically normalized to 100%). Current sum: {weightsSum}%
              </p>
            </div>
            <button onClick={handleRecalculate} disabled={recalculating} className="btn-primary">
              {recalculating ? 'Recalculating...' : 'Apply & Recalculate'}
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-5">
            {(
              [
                ['technical_skills', 'Technical Skills'],
                ['relevant_experience', 'Experience'],
                ['project_experience', 'Projects'],
                ['education_requirements', 'Education'],
                ['job_description_relevance', 'JD Relevance'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex justify-between text-xs font-medium">
                  <span>{label}</span>
                  <span>{weights[key]}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={weights[key]}
                  onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                  className="mt-2 w-full accent-blue-600"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters & Compare Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, skill, or email..."
              className="enterprise-input pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="enterprise-input w-44"
          >
            <option value="all">All HR Statuses</option>
            <option value="pending_review">Pending Review</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="in_review">In Review</option>
            <option value="rejected">Rejected</option>
          </select>
          <button type="submit" className="btn-secondary">
            Filter
          </button>
        </form>

        {selectedCompareIds.length >= 2 && (
          <button
            onClick={() =>
              navigate(`/compare?jobId=${selectedJobId}&ids=${selectedCompareIds.join(',')}`)
            }
            className="btn-primary"
          >
            <GitCompare className="h-4 w-4" />
            Compare Selected ({selectedCompareIds.length})
          </button>
        )}
      </div>

      {/* Rankings List */}
      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="enterprise-card h-36 animate-pulse" />
          ))}
        </div>
      ) : rankings.length === 0 ? (
        <div className="enterprise-card p-12 text-center">
          <p className="text-base font-semibold text-navy-900 dark:text-white">No ranked candidates for this job yet</p>
          <p className="mt-1 text-sm text-slate-500">
            Upload resumes and run AI screening to see ranked candidates here.
          </p>
          <Link to={`/upload?jobId=${selectedJobId}`} className="btn-primary mt-4">
            Upload & Screen Resumes
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {rankings.map((r) => (
            <div key={r.id} className="enterprise-card p-5 transition hover:border-blue-300 dark:hover:border-blue-800">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                {/* Left Rank + Candidate Info */}
                <div className="flex items-start gap-4">
                  <div className="flex flex-col items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedCompareIds.includes(r.candidate_id)}
                      onChange={() => toggleCompare(r.candidate_id)}
                      title="Select for side-by-side comparison"
                      className="h-4 w-4 rounded accent-blue-600"
                    />
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-800 text-sm font-bold text-white dark:bg-blue-600">
                      #{r.rank}
                    </div>
                    {r.hr_override_rank != null && (
                      <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        AI #{r.ai_rank}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        to={`/candidates/${r.candidate_id}`}
                        className="text-lg font-semibold text-navy-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
                      >
                        {r.candidate_name}
                      </Link>
                      <ScoreBadge score={r.match_score} />
                      <StatusBadge status={r.hr_status} />
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>{r.candidate_email || 'Email not mentioned'}</span>
                      <span>
                        Exp:{' '}
                        {r.total_experience_years != null ? `${r.total_experience_years} yrs` : 'Unverified'}
                      </span>
                      <span>Edu: {r.education_summary}</span>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300">{r.explanation}</p>

                    {r.hr_override_reason && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        HR Rank Override Reason: {r.hr_override_reason}
                      </p>
                    )}

                    {/* Matched vs Skill Gap vs Unverified Info */}
                    <div className="flex flex-wrap gap-4 pt-1 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">Matched:</span>
                        {r.matched_skills.length > 0 ? (
                          r.matched_skills.map((s) => (
                            <span
                              key={s}
                              className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                            >
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </div>

                      {r.missing_required_skills.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-rose-700 dark:text-rose-400">Skill Gap:</span>
                          {r.missing_required_skills.map((s) => (
                            <span
                              key={s}
                              className="rounded bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {r.missing_information.length > 0 && (
                      <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>Unverified / Missing Info:</strong> {r.missing_information.join(' • ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Action Buttons */}
                <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col lg:items-end">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => handleQuickDecision(r.candidate_id, 'shortlist')}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      <Star className="h-3.5 w-3.5" />
                      Shortlist
                    </button>
                    <button
                      onClick={() => handleQuickDecision(r.candidate_id, 'mark_for_review')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Review
                    </button>
                    <button
                      onClick={() => handleQuickDecision(r.candidate_id, 'reject')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => {
                        setOverrideTarget(r);
                        setOverrideRankVal(r.rank);
                      }}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5" />
                      Override Rank
                    </button>
                    <button
                      onClick={() => api.downloadResume(r.resume_id, `${r.candidate_name}.pdf`)}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Resume
                    </button>
                    <Link to={`/candidates/${r.candidate_id}`} className="btn-primary px-2.5 py-1.5 text-xs">
                      Profile
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Override Rank Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={handleSubmitOverride} className="enterprise-card w-full max-w-md space-y-4 p-6">
            <h3 className="text-lg font-semibold">Override Candidate Rank</h3>
            <p className="text-xs text-slate-500">
              Adjusting rank for <strong>{overrideTarget.candidate_name}</strong> (AI Rank #{overrideTarget.ai_rank}).
              All overrides are logged for audit transparency.
            </p>
            <div>
              <label className="mb-1 block text-sm font-medium">New Target Rank</label>
              <input
                type="number"
                min={1}
                required
                value={overrideRankVal}
                onChange={(e) => setOverrideRankVal(Number(e.target.value))}
                className="enterprise-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Recorded HR Reason</label>
              <textarea
                rows={3}
                required
                minLength={3}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Strong domain portfolio in open-source repositories verified during phone screen."
                className="enterprise-input"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOverrideTarget(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Override
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
