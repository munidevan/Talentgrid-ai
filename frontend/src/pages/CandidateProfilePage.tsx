import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  Download,
  FileDown,
  FolderGit2,
  Mail,
  MessageSquarePlus,
  Mic,
  Phone,
  ShieldAlert,
  Star,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { ScoreBadge, StatusBadge } from '../components/StatusBadge';
import { Candidate, CandidateStatus, InterviewSession, RankingItem } from '../types';

export const CandidateProfilePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [rankings, setRankings] = useState<RankingItem[]>([]);
  const [analyses, setAnalyses] = useState<any[]>([]);
  const [interviews, setInterviews] = useState<InterviewSession[]>([]);
  const [crossJobMatches, setCrossJobMatches] = useState<any[]>([]);
  const [noteText, setNoteText] = useState('');
  const [loading, setLoading] = useState(true);
  const [comparingJobs, setComparingJobs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.getCandidateDetail(id);
      setCandidate(res.candidate);
      setRankings(res.rankings || []);
      setAnalyses(res.analyses || []);
      try {
        const ivRes = await api.listInterviewSessions();
        setInterviews((ivRes.sessions || []).filter((s: InterviewSession) => s.candidate_id === id));
      } catch {
        setInterviews([]);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [id]);

  const handleDecision = async (action: string, status?: CandidateStatus) => {
    if (!id) return;
    setError(null);
    try {
      await api.recordDecision(id, {
        action,
        status,
        note: noteText.trim() || undefined,
      });
      setNoteText('');
      await loadProfile();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCompareAllJobs = async () => {
    if (!id) return;
    setComparingJobs(true);
    try {
      const res = await api.compareResumeAcrossJobs(id);
      setCrossJobMatches(res.job_matches || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setComparingJobs(false);
    }
  };

  const handleDeleteCandidate = async () => {
    if (!id) return;
    if (!window.confirm('Permanently delete this candidate profile, resume file, and all analysis records?')) return;
    try {
      await api.deleteCandidate(id);
      navigate('/upload');
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) {
    return <div className="enterprise-card h-64 animate-pulse" />;
  }

  if (!candidate) {
    return (
      <div className="enterprise-card p-8 text-center">
        <p className="text-rose-600">{error || 'Candidate not found.'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button onClick={() => navigate(-1)} className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => api.downloadResume(candidate.resume_id, `${candidate.full_name}.pdf`)}
            className="btn-secondary"
          >
            <Download className="h-4 w-4" />
            Download Resume
          </button>
          <button
            onClick={handleDeleteCandidate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
          >
            <Trash2 className="h-4 w-4" />
            Delete Candidate Data
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Top Candidate Card */}
      <div className="enterprise-card p-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-navy-900 dark:text-white">{candidate.full_name}</h1>
              <StatusBadge status={candidate.hr_status} />
              {candidate.languages.map((lang) => (
                <span
                  key={lang}
                  className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  {lang}
                </span>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-4 w-4" />
                {candidate.email || 'Email not mentioned'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-4 w-4" />
                {candidate.phone || 'Phone not mentioned'}
              </span>
              {candidate.location && <span>Location: {candidate.location}</span>}
              <span>
                Experience:{' '}
                <strong>
                  {candidate.total_experience_years != null
                    ? `${candidate.total_experience_years} years`
                    : 'Not explicitly stated'}
                </strong>
              </span>
            </div>

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {candidate.summary}
            </p>
          </div>

          {/* HR Decision Panel */}
          <div className="flex shrink-0 flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleDecision('shortlist')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Star className="h-3.5 w-3.5" />
                Shortlist
              </button>
              <button
                onClick={() => handleDecision('mark_for_review')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-400"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Mark for Review
              </button>
              <button
                onClick={() => handleDecision('reject')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
            <select
              value={candidate.hr_status}
              onChange={(e) => handleDecision('change_status', e.target.value as CandidateStatus)}
              className="enterprise-input text-xs"
            >
              <option value="pending_review">Status: Pending Review</option>
              <option value="in_review">Status: In Review</option>
              <option value="shortlisted">Status: Shortlisted</option>
              <option value="hired">Status: Hired</option>
              <option value="rejected">Status: Rejected</option>
            </select>
          </div>
        </div>

        {candidate.missing_information.length > 0 && (
          <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4" />
              Unverified / Missing Information in Resume (never fabricated)
            </div>
            <ul className="mt-1 list-disc pl-5">
              {candidate.missing_information.map((m, idx) => (
                <li key={idx}>{m}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Main Detail Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Technical Skills */}
          <div className="enterprise-card p-6">
            <h2 className="text-base font-semibold">Extracted Technical Skills ({candidate.technical_skills.length})</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {candidate.technical_skills.length > 0 ? (
                candidate.technical_skills.map((sk) => (
                  <span
                    key={sk}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                  >
                    {sk}
                  </span>
                ))
              ) : (
                <p className="text-sm text-slate-500">No technical skills extracted.</p>
              )}
            </div>
          </div>

          {/* Work Experience */}
          <div className="enterprise-card p-6">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-blue-600" />
              <h2 className="text-base font-semibold">Work Experience</h2>
            </div>
            <div className="mt-3 space-y-2">
              {candidate.work_experience.length > 0 ? (
                candidate.work_experience.map((w, i) => (
                  <div key={i} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
                    {w.summary}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">No explicit work experience entries extracted.</p>
              )}
            </div>
          </div>

          {/* Projects */}
          <div className="enterprise-card p-6">
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-4 w-4 text-blue-600" />
              <h2 className="text-base font-semibold">Projects</h2>
            </div>
            <div className="mt-3 space-y-2.5">
              {candidate.projects.length > 0 ? (
                candidate.projects.map((p, i) => (
                  <div key={i} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                    <p>{p.title_or_summary}</p>
                    {p.skills.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {p.skills.map((s) => (
                          <span key={s} className="rounded bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">No dedicated project section detected.</p>
              )}
            </div>
          </div>

          {/* Education & Certifications */}
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="enterprise-card p-6">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-blue-600" />
                <h2 className="text-base font-semibold">Education</h2>
              </div>
              <div className="mt-3 space-y-2">
                {candidate.education.length > 0 ? (
                  candidate.education.map((e, i) => (
                    <div key={i} className="text-sm">
                      <p className="font-medium">{e.degree}</p>
                      <p className="text-xs text-slate-500">{e.details}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">Not mentioned in resume.</p>
                )}
              </div>
            </div>

            <div className="enterprise-card p-6">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-blue-600" />
                <h2 className="text-base font-semibold">Certifications</h2>
              </div>
              <div className="mt-3 space-y-1.5">
                {candidate.certifications.length > 0 ? (
                  candidate.certifications.map((c, i) => (
                    <p key={i} className="text-sm text-slate-700 dark:text-slate-300">
                      • {c}
                    </p>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">No certifications detected.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Multi-Job Match, Notes, Analysis History */}
        <div className="space-y-6">
          {/* Job Ranking Breakdown */}
          <div className="enterprise-card space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Role Match Scores</h2>
              <button onClick={handleCompareAllJobs} disabled={comparingJobs} className="text-xs font-semibold text-blue-600 hover:underline">
                {comparingJobs ? 'Comparing...' : 'Compare All Jobs'}
              </button>
            </div>

            {rankings.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{r.job_title}</span>
                  <ScoreBadge score={r.match_score} />
                </div>
                <div className="mt-2 space-y-1 text-xs text-slate-500">
                  <div className="flex justify-between">
                    <span>Technical Skills</span>
                    <span>{r.score_breakdown.technical_skills}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Relevant Experience</span>
                    <span>{r.score_breakdown.relevant_experience}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Projects</span>
                    <span>{r.score_breakdown.project_experience}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Education</span>
                    <span>{r.score_breakdown.education_requirements}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>JD Relevance</span>
                    <span>{r.score_breakdown.job_description_relevance}%</span>
                  </div>
                </div>
              </div>
            ))}

            {crossJobMatches.length > 0 && (
              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-xs font-semibold uppercase text-slate-500">All Open Roles Comparison</p>
                {crossJobMatches.map((m) => (
                  <div key={m.job_id} className="flex items-center justify-between text-xs">
                    <span className="font-medium">{m.job_title}</span>
                    <ScoreBadge score={m.match_score} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* HR Notes */}
          <div className="enterprise-card space-y-4 p-6">
            <h2 className="text-base font-semibold">HR Review Notes</h2>
            <div className="space-y-2">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Add interview feedback or verification notes..."
                className="enterprise-input text-sm"
              />
              <button
                type="button"
                disabled={!noteText.trim()}
                onClick={() => handleDecision('add_note')}
                className="btn-primary w-full"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Add Note
              </button>
            </div>
            <div className="space-y-2">
              {candidate.notes.map((n) => (
                <div key={n.id} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                  <p className="font-semibold">{n.author_name}</p>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{n.text}</p>
                  <p className="mt-1 text-[10px] text-slate-400">{new Date(n.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Analysis History */}
          <div className="enterprise-card space-y-3 p-6">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-slate-500" />
              <h2 className="text-base font-semibold">Analysis History ({analyses.length})</h2>
            </div>
            {analyses.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                <p className="font-medium">Parser: {a.parser_used}</p>
                <p className="text-slate-500">{new Date(a.created_at).toLocaleString()}</p>
              </div>
            ))}
          </div>

          {/* Voice Interview Reports */}
          <div className="enterprise-card space-y-3 p-6">
            <div className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-blue-600" />
              <h2 className="text-base font-semibold">AI Voice Interviews ({interviews.length})</h2>
            </div>
            {interviews.length === 0 ? (
              <p className="text-xs text-slate-500">No AI voice interviews recorded yet.</p>
            ) : (
              interviews.map((iv) => (
                <div key={iv.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1.5 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{iv.job_title}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold dark:bg-slate-800">
                      {iv.status}
                      {iv.report ? ` · ${iv.report.overall_score}%` : ''}
                    </span>
                  </div>
                  {iv.report && (
                    <button
                      type="button"
                      onClick={() => api.downloadInterviewPdf(iv.id, iv.candidate_name)}
                      className="btn-secondary mt-1 inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      <FileDown className="h-3.5 w-3.5" /> Download Interview PDF
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
