import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GitCompare } from 'lucide-react';
import { api } from '../lib/api';
import { ScoreBadge, StatusBadge } from '../components/StatusBadge';
import { Candidate, Job, RankingItem } from '../types';

export const CompareCandidatesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState(searchParams.get('jobId') || '');
  const [rankings, setRankings] = useState<RankingItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    (searchParams.get('ids') || '').split(',').filter(Boolean)
  );
  const [comparison, setComparison] = useState<Array<{ candidate: Candidate; ranking: RankingItem | null }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .listJobs()
      .then((res) => {
        const list: Job[] = res.jobs || [];
        setJobs(list);
        if (!selectedJobId && list.length > 0) setSelectedJobId(list[0].id);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!selectedJobId) return;
    api
      .getJobRankings(selectedJobId)
      .then((res) => {
        const list: RankingItem[] = res.rankings || [];
        setRankings(list);
        if (selectedIds.length < 2 && list.length >= 2) {
          setSelectedIds([list[0].candidate_id, list[1].candidate_id]);
        }
      })
      .catch((err) => setError(err.message));
  }, [selectedJobId]);

  const runCompare = async () => {
    if (!selectedJobId || selectedIds.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.compareCandidates(selectedJobId, selectedIds);
      setComparison(res.comparison || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedJobId && selectedIds.length >= 2) {
      runCompare();
    }
  }, [selectedJobId, selectedIds.join(',')]);

  const toggleCandidate = (cid: string) => {
    setSelectedIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : prev.length < 5 ? [...prev, cid] : prev
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
            Candidate Side-by-Side Comparison
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Select 2 to 5 ranked candidates to compare technical skills, experience, projects, and education.
          </p>
        </div>

        <select
          value={selectedJobId}
          onChange={(e) => {
            setSelectedJobId(e.target.value);
            setSelectedIds([]);
          }}
          className="enterprise-input w-64"
        >
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Candidate Picker Pills */}
      <div className="enterprise-card p-4">
        <p className="mb-2.5 text-xs font-semibold uppercase text-slate-500">
          Select Candidates to Compare ({selectedIds.length}/5)
        </p>
        <div className="flex flex-wrap gap-2">
          {rankings.map((r) => {
            const active = selectedIds.includes(r.candidate_id);
            return (
              <button
                key={r.candidate_id}
                onClick={() => toggleCandidate(r.candidate_id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800'
                }`}
              >
                #{r.rank} {r.candidate_name} ({r.match_score.toFixed(1)}%)
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="enterprise-card h-64 animate-pulse" />
      ) : comparison.length < 2 ? (
        <div className="enterprise-card p-10 text-center">
          <GitCompare className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-3 text-sm text-slate-500">Select at least 2 ranked candidates to view comparison.</p>
        </div>
      ) : (
        <div className="enterprise-card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40">
              <tr>
                <th className="w-48 px-6 py-4 text-xs font-semibold uppercase text-slate-500">Criterion</th>
                {comparison.map(({ candidate }) => (
                  <th key={candidate.id} className="min-w-[220px] px-4 py-4 font-semibold text-navy-900 dark:text-white">
                    {candidate.full_name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Overall Match Score</td>
                {comparison.map(({ candidate, ranking }) => (
                  <td key={candidate.id} className="px-4 py-3.5">
                    {ranking ? <ScoreBadge score={ranking.match_score} /> : '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">HR Status</td>
                {comparison.map(({ candidate }) => (
                  <td key={candidate.id} className="px-4 py-3.5">
                    <StatusBadge status={candidate.hr_status} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Technical Skills Score</td>
                {comparison.map(({ candidate, ranking }) => (
                  <td key={candidate.id} className="px-4 py-3.5 tabular-nums">
                    {ranking ? `${ranking.score_breakdown.technical_skills}%` : '-'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Relevant Experience</td>
                {comparison.map(({ candidate, ranking }) => (
                  <td key={candidate.id} className="px-4 py-3.5">
                    <p className="font-medium">
                      {candidate.total_experience_years != null ? `${candidate.total_experience_years} yrs` : 'Unverified'}
                    </p>
                    {ranking && (
                      <p className="text-xs text-slate-500">Score: {ranking.score_breakdown.relevant_experience}%</p>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Projects</td>
                {comparison.map(({ candidate, ranking }) => (
                  <td key={candidate.id} className="px-4 py-3.5">
                    <p>{candidate.projects.length} project(s)</p>
                    {ranking && (
                      <p className="text-xs text-slate-500">Score: {ranking.score_breakdown.project_experience}%</p>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Education</td>
                {comparison.map(({ candidate }) => (
                  <td key={candidate.id} className="px-4 py-3.5 text-xs">
                    {candidate.education.length > 0
                      ? candidate.education.map((e) => e.degree).join(', ')
                      : 'Not mentioned'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Matched Skills</td>
                {comparison.map(({ candidate, ranking }) => (
                  <td key={candidate.id} className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {(ranking?.matched_skills || []).map((s) => (
                        <span key={s} className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3.5 font-medium text-slate-600 dark:text-slate-400">Skill Gaps</td>
                {comparison.map(({ candidate, ranking }) => (
                  <td key={candidate.id} className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {(ranking?.missing_required_skills || []).map((s) => (
                        <span key={s} className="rounded bg-rose-50 px-2 py-0.5 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
