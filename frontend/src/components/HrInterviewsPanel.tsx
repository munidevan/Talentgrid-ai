import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  FileDown,
  MessageSquareText,
  Mic,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { InterviewSession } from '../types';

interface Props {
  selectedJobId: string;
}

export const HrInterviewsPanel: React.FC<Props> = ({ selectedJobId }) => {
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'in_progress' | 'completed'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadSessions = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listInterviewSessions({
        status_filter: statusFilter,
        job_id: selectedJobId || undefined,
      });
      setSessions(res.sessions || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load interview sessions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, [statusFilter, selectedJobId]);

  const handleCopyInvite = async (session: InterviewSession) => {
    const link = `${window.location.origin}${session.invite_path || `/interview/${session.session_token}`}`;
    await navigator.clipboard.writeText(link);
    setCopiedId(session.id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const handleDelete = async (sessionId: string) => {
    try {
      await api.deleteInterviewSession(sessionId);
      await loadSessions();
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    }
  };

  const pendingCount = sessions.filter((s) => s.status !== 'completed').length;
  const completedCount = sessions.filter((s) => s.status === 'completed').length;

  return (
    <div className="space-y-5">
      <div className="enterprise-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-navy-900 dark:text-white flex items-center gap-2">
              <Mic className="h-5 w-5 text-brand-600" /> HR AI Voice Interviews Dashboard
            </h2>
            <p className="text-xs text-slate-500">
              Pending ({pendingCount}) · Completed ({completedCount}) · View transcripts, rubric scores, and download interview PDF reports.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="enterprise-input text-xs w-auto"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
            <button type="button" onClick={loadSessions} className="btn-secondary text-xs inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading interview sessions...</p>
        ) : sessions.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            No voice interview sessions yet. In the <strong>Upload & Rank</strong> or <strong>AI Job Matching Search</strong> tab, click <strong>Invite Voice AI</strong> next to any ranked candidate to generate their secure interview link.
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => {
              const isExpanded = expandedId === s.id;
              return (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-base">{s.candidate_name}</span>
                        <span className="text-xs text-slate-500">· {s.job_title}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                            s.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                          }`}
                        >
                          {s.status === 'completed' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {s.status}
                        </span>
                        {s.report && (
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-600 text-white">
                            Score: {s.report.overall_score}%
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Access Code: <strong>{s.access_code}</strong> · Consent: {s.consent_given ? 'Granted' : 'Pending'} · Questions Answered: {s.transcript?.length || 0}/{s.questions?.length || 0}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyInvite(s)}
                        className="btn-secondary text-xs inline-flex items-center gap-1"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {copiedId === s.id ? 'Copied Link!' : 'Copy Interview Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : s.id)}
                        className="btn-secondary text-xs inline-flex items-center gap-1"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" />
                        {isExpanded ? 'Hide Details' : 'Transcript & Report'}
                      </button>
                      {s.status === 'completed' && (
                        <button
                          type="button"
                          onClick={() => api.downloadInterviewPdf(s.id, s.candidate_name)}
                          className="btn-primary text-xs inline-flex items-center gap-1"
                        >
                          <FileDown className="h-3.5 w-3.5" /> PDF Report
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className="btn-secondary text-xs text-rose-600 hover:bg-rose-50 px-2"
                        title="Delete interview session"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
                      {/* Performance Report */}
                      {s.report && (
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-900 space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Rubric Performance Assessment (Bias-Free)
                          </h4>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                            <div className="p-2 rounded bg-white dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Relevance</div>
                              <div className="font-bold text-sm">{s.report.technical_answer_relevance}%</div>
                            </div>
                            <div className="p-2 rounded bg-white dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Tech Knowledge</div>
                              <div className="font-bold text-sm">{s.report.technical_knowledge}%</div>
                            </div>
                            <div className="p-2 rounded bg-white dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Problem Solving</div>
                              <div className="font-bold text-sm">{s.report.problem_solving_explanation}%</div>
                            </div>
                            <div className="p-2 rounded bg-white dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Project Depth</div>
                              <div className="font-bold text-sm">{s.report.project_understanding}%</div>
                            </div>
                            <div className="p-2 rounded bg-white dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                              <div className="text-slate-500">Clarity</div>
                              <div className="font-bold text-sm">{s.report.communication_clarity}%</div>
                            </div>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-3 text-xs">
                            <div>
                              <strong className="text-emerald-700 dark:text-emerald-400">Strengths:</strong>
                              <ul className="list-disc pl-4 mt-1 space-y-0.5">
                                {s.report.strengths.map((st, idx) => (
                                  <li key={idx}>{st}</li>
                                ))}
                              </ul>
                            </div>
                            <div>
                              <strong className="text-amber-700 dark:text-amber-400">Areas to Improve:</strong>
                              <ul className="list-disc pl-4 mt-1 space-y-0.5">
                                {s.report.areas_for_improvement.map((imp, idx) => (
                                  <li key={idx}>{imp}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-500">{s.report.hr_recommendation_note}</p>
                        </div>
                      )}

                      {/* Questions & Responses Transcript */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          AI Questions & Candidate Transcript
                        </h4>
                        {(s.transcript || []).length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No candidate answers recorded yet. Share the interview link above with {s.candidate_name}.
                          </p>
                        ) : (
                          s.transcript.map((item, idx) => (
                            <div
                              key={`${item.question_id}-${idx}`}
                              className="p-3 rounded-lg bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                            >
                              <p className="font-semibold text-brand-700 dark:text-brand-300">
                                Q{idx + 1} ({item.category}): {item.question}
                              </p>
                              <p className="text-slate-700 dark:text-slate-200">
                                {item.skipped ? <em>Skipped</em> : item.answer}
                              </p>
                              {item.evaluation?.feedback && (
                                <p className="text-[11px] text-slate-500">AI Rubric Note: {item.evaluation.feedback}</p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
