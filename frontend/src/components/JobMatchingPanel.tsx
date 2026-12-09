import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Columns,
  Download,
  Mic,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import { ScoreBadge } from './StatusBadge';
import type { JobMatchResult, PredefinedRole } from '../types';

interface Props {
  predefinedRoles: PredefinedRole[];
  selectedJobId: string;
  onInviteCandidate: (candidateId: string, candidateName: string) => void;
}

export const JobMatchingPanel: React.FC<Props> = ({
  predefinedRoles,
  selectedJobId,
  onInviteCandidate,
}) => {
  const [roleKey, setRoleKey] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [minExp, setMinExp] = useState('');
  const [projectKw, setProjectKw] = useState('');
  const [semanticQuery, setSemanticQuery] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState<JobMatchResult[]>([]);
  const [targetTitle, setTargetTitle] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const skillsFilter = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.matchSearch({
        predefined_role_key: roleKey || undefined,
        job_title: jobTitle.trim() || undefined,
        custom_description: customDesc.trim() || undefined,
        skills_filter: skillsFilter.length ? skillsFilter : undefined,
        min_experience_years: minExp ? Number(minExp) : undefined,
        project_keyword: projectKw.trim() || undefined,
        semantic_query: semanticQuery.trim() || undefined,
      });
      setMatches(res.matches || []);
      setTargetTitle(res.target_job?.title || 'Job Match Results');
      setHasSearched(true);
      setCompareIds([]);
    } catch (err: any) {
      setError(err?.message || 'Job matching search failed.');
    } finally {
      setLoading(false);
    }
  };

  const toggleCompare = (resumeId: string) => {
    setCompareIds((prev) =>
      prev.includes(resumeId) ? prev.filter((id) => id !== resumeId) : [...prev, resumeId].slice(0, 4)
    );
  };

  const comparedItems = matches.filter((m) => compareIds.includes(m.resume_id));

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearch} className="enterprise-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-navy-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-brand-600" /> AI Job Matching Engine
            </h2>
            <p className="text-xs text-slate-500">
              Search all uploaded candidates by predefined role, custom job description, skills, experience, projects, or semantic query.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-500 block mb-1">Predefined Role Template</label>
            <select
              value={roleKey}
              onChange={(e) => setRoleKey(e.target.value)}
              className="enterprise-input text-sm"
            >
              <option value="">-- Optional Predefined Role --</option>
              {predefinedRoles.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 block mb-1">Custom Job Title</label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g., AI Backend Engineer"
              className="enterprise-input text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 block mb-1">Skills (comma separated)</label>
            <input
              type="text"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              placeholder="e.g., Python, FastAPI, Docker"
              className="enterprise-input text-sm"
            />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-500 block mb-1">Min Experience (years)</label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={minExp}
              onChange={(e) => setMinExp(e.target.value)}
              placeholder="e.g., 2"
              className="enterprise-input text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 block mb-1">Project Keyword</label>
            <input
              type="text"
              value={projectKw}
              onChange={(e) => setProjectKw(e.target.value)}
              placeholder="e.g., rag, microservice, dashboard"
              className="enterprise-input text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 block mb-1">Semantic Search Query</label>
            <input
              type="text"
              value={semanticQuery}
              onChange={(e) => setSemanticQuery(e.target.value)}
              placeholder="e.g., scalable NLP pipeline in production"
              className="enterprise-input text-sm"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-500 block mb-1">Custom Job Description (optional)</label>
          <textarea
            rows={2}
            value={customDesc}
            onChange={(e) => setCustomDesc(e.target.value)}
            placeholder="Paste full job description requirements..."
            className="enterprise-input text-sm"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={loading} className="btn-primary text-sm inline-flex items-center gap-2">
            <Search className="h-4 w-4" />
            {loading ? 'Matching All Candidates...' : 'Run AI Job Match Search'}
          </button>
        </div>
      </form>

      {/* Side-by-side Comparison Matrix if 2+ selected */}
      {comparedItems.length >= 2 && (
        <div className="enterprise-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Columns className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-bold">Candidate Comparison ({comparedItems.length} selected)</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-4">Candidate</th>
                  <th className="py-2 pr-4">Match %</th>
                  <th className="py-2 pr-4">Exp Relevance</th>
                  <th className="py-2 pr-4">Matching Skills</th>
                  <th className="py-2 pr-4">Missing Required</th>
                </tr>
              </thead>
              <tbody>
                {comparedItems.map((c) => (
                  <tr key={c.resume_id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 pr-4 font-semibold">{c.candidate_name}</td>
                    <td className="py-2.5 pr-4">{c.match_percentage}%</td>
                    <td className="py-2.5 pr-4">{c.experience_relevance}%</td>
                    <td className="py-2.5 pr-4">{c.matching_skills.join(', ') || 'None'}</td>
                    <td className="py-2.5 pr-4 text-rose-600">{c.missing_required_skills.join(', ') || 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ranked Match Results */}
      {hasSearched && (
        <div className="enterprise-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">
              {targetTitle} — {matches.length} Candidate{matches.length === 1 ? '' : 's'} Matched (Sorted High to Low)
            </h3>
          </div>

          {matches.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No uploaded candidates matched the selected filters. Try broadening your experience or project keywords.
            </div>
          ) : (
            <div className="space-y-3">
              {matches.map((m, idx) => (
                <div
                  key={m.resume_id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          checked={compareIds.includes(m.resume_id)}
                          onChange={() => toggleCompare(m.resume_id)}
                          title="Select for comparison"
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span className="text-xs font-bold px-2 py-0.5 rounded bg-navy-800 text-white">
                          #{idx + 1}
                        </span>
                        {m.candidate_id ? (
                          <Link
                            to={`/candidates/${m.candidate_id}`}
                            className="font-semibold text-base hover:text-brand-600"
                          >
                            {m.candidate_name}
                          </Link>
                        ) : (
                          <span className="font-semibold text-base">{m.candidate_name}</span>
                        )}
                        <ScoreBadge score={m.match_percentage} />
                        {m.semantic_relevance != null && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
                            Semantic: {m.semantic_relevance}%
                          </span>
                        )}
                        {m.domain_fit_label && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-navy-800">
                            {m.domain_fit_label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Exp Relevance: {m.experience_relevance}%
                        {m.total_experience_years != null ? ` (${m.total_experience_years} yrs)` : ''}
                      </p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{m.match_explanation}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => api.downloadResume(m.resume_id, `${m.candidate_name}.pdf`)}
                        className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                      >
                        <Download className="h-3.5 w-3.5" /> Resume
                      </button>
                      {m.candidate_id && selectedJobId && (
                        <button
                          type="button"
                          onClick={() => onInviteCandidate(m.candidate_id!, m.candidate_name)}
                          className="btn-primary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                        >
                          <Mic className="h-3.5 w-3.5" /> Invite Voice AI
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {m.matching_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                      >
                        {s}
                      </span>
                    ))}
                    {m.missing_required_skills.map((s) => (
                      <span
                        key={s}
                        className="rounded bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                      >
                        Gap: {s}
                      </span>
                    ))}
                  </div>

                  {m.relevant_projects.length > 0 && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      <strong>Relevant Projects:</strong> {m.relevant_projects.join(' • ')}
                    </p>
                  )}

                  {m.missing_information.length > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      Unverified Info (distinct from skill gap): {m.missing_information.join(' • ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
