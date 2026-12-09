import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Briefcase,
  CheckCircle2,
  FileText,
  KeyRound,
  LogOut,
  Mic,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';
import type { InterviewSession, PredefinedRole } from '../types';

export const CandidateHomePage: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [roles, setRoles] = useState<PredefinedRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Invite link / access code opener
  const [inviteInput, setInviteInput] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [openingInvite, setOpeningInvite] = useState(false);

  // Self-start interview with resume upload + job selection
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [roleKey, setRoleKey] = useState('python_developer');
  const [useCustomJd, setUseCustomJd] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [startingSelf, setStartingSelf] = useState(false);
  const [lastMatchInfo, setLastMatchInfo] = useState<{
    match_score: number;
    matched_skills: string[];
    missing_required_skills: string[];
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [sessRes, rolesRes] = await Promise.all([
        api.listMyCandidateInterviews(),
        api.getPredefinedRoles(),
      ]);
      setSessions(sessRes.sessions || []);
      const fetchedRoles = rolesRes.roles || [];
      setRoles(fetchedRoles);
      if (fetchedRoles.length && !fetchedRoles.some((r: PredefinedRole) => r.key === roleKey)) {
        setRoleKey(fetchedRoles[0].key);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load candidate portal data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inviteInput.trim();
    if (!raw) return;
    setInviteError('');
    setOpeningInvite(true);
    try {
      // Extract token if full URL/path was pasted
      const extracted = raw.includes('/interview/') ? raw.split('/interview/').pop() || raw : raw;
      const cleanToken = extracted.replace(/^\/+|\/+$/g, '');
      await api.getInterviewByToken(cleanToken);
      navigate(`/candidate/interview/${encodeURIComponent(cleanToken)}`);
    } catch (err: any) {
      setInviteError(err?.message || 'Invalid or expired interview link / access code.');
    } finally {
      setOpeningInvite(false);
    }
  };

  const handleSelfStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please upload your PDF or DOCX resume to start the AI voice interview.');
      return;
    }
    setStartingSelf(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('role_key', roleKey);
      if (useCustomJd && customTitle.trim() && customDesc.trim()) {
        formData.append('custom_job_title', customTitle.trim());
        formData.append('custom_job_description', customDesc.trim());
      }
      const res = await api.candidateSelfStartInterview(formData);
      if (res.job_match) {
        setLastMatchInfo(res.job_match);
      }
      navigate(`/candidate/interview/${encodeURIComponent(res.session_token)}`);
    } catch (err: any) {
      setError(err?.message || 'Failed to analyze resume and launch interview.');
    } finally {
      setStartingSelf(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-navy-950 text-navy-900 dark:text-slate-100">
      <header className="bg-white dark:bg-navy-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <Mic className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold">HireRank AI — Candidate Voice Interview Portal</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {user?.full_name} ({user?.email})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} className="btn-secondary p-2" title="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={() => {
                logout();
                navigate('/');
              }}
              className="btn-secondary text-xs inline-flex items-center gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Intro banner */}
        <div className="card p-6 sm:p-7">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400 mb-2">
            <ShieldCheck className="h-4 w-4" /> Verified Candidate Session · Isolated Access
          </div>
          <h2 className="text-2xl font-bold">Welcome, {user?.full_name || 'Candidate'}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Attend your assigned HR voice interview or upload your resume to start a personalized Female AI Voice Interview grounded strictly in your resume evidence.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Upload Resume & Start Personalized Female AI Voice Interview */}
          <form onSubmit={handleSelfStart} className="card p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-brand-100 dark:bg-brand-900/40 text-brand-600 flex items-center justify-center">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold">Start AI Female Voice Interview</h3>
                <p className="text-xs text-slate-500">
                  Upload your resume, choose your target job role, and get matched questions
                </p>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1.5">
                1. Upload Your Resume (PDF or DOCX)
              </label>
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-500 cursor-pointer bg-slate-50/60 dark:bg-navy-900/50">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Upload className="h-4 w-4 text-brand-600 shrink-0" />
                  <span className="text-sm truncate">
                    {selectedFile ? selectedFile.name : 'Choose PDF or DOCX resume...'}
                  </span>
                </div>
                <span className="text-xs font-semibold text-brand-600 shrink-0">Browse</span>
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  2. Target Job Role
                </label>
                <button
                  type="button"
                  onClick={() => setUseCustomJd(!useCustomJd)}
                  className="text-xs font-medium text-brand-600 hover:underline"
                >
                  {useCustomJd ? 'Use Predefined Role' : 'Enter Custom Job Description'}
                </button>
              </div>

              {!useCustomJd ? (
                <select
                  value={roleKey}
                  onChange={(e) => setRoleKey(e.target.value)}
                  className="input-field text-sm"
                >
                  {roles.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.title} ({r.department})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    placeholder="Job Title (e.g., Senior Python Backend Engineer)"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="input-field text-sm"
                    required={useCustomJd}
                  />
                  <textarea
                    rows={3}
                    placeholder="Paste job responsibilities and required skills..."
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                    className="input-field text-sm"
                    required={useCustomJd}
                  />
                </div>
              )}
            </div>

            {lastMatchInfo && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs">
                Resume Job Match: <strong>{lastMatchInfo.match_score}%</strong>
              </div>
            )}

            <button
              type="submit"
              disabled={startingSelf}
              className="btn-primary w-full inline-flex items-center justify-center gap-2"
            >
              <Mic className="h-4 w-4" />
              {startingSelf ? 'Analyzing Resume & Generating Questions...' : 'Analyze Resume & Start Voice Interview'}
            </button>
          </form>

          {/* Redeem HR Interview Link or Access Code */}
          <div className="space-y-6">
            <form onSubmit={handleOpenInvite} className="card p-6 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 flex items-center justify-center">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Have an HR Interview Link or Code?</h3>
                  <p className="text-xs text-slate-500">
                    Paste your recruiter&apos;s interview URL token or access code
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder="Enter access code or /interview/..."
                  className="input-field text-sm flex-1"
                />
                <button
                  type="submit"
                  disabled={openingInvite || !inviteInput.trim()}
                  className="btn-primary text-sm shrink-0"
                >
                  {openingInvite ? 'Opening...' : 'Join'}
                </button>
              </div>
              {inviteError && <p className="text-xs text-red-600">{inviteError}</p>}
            </form>

            {/* Assigned & Completed Sessions */}
            <div className="card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-brand-600" /> Your Interview Sessions
                </h3>
                <span className="text-xs text-slate-500">{sessions.length} total</span>
              </div>

              {loading ? (
                <p className="text-sm text-slate-500">Loading your interview sessions...</p>
              ) : sessions.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  No HR-assigned interviews yet. Upload your resume on the left to start a voice interview immediately, or enter an HR invite code above.
                </div>
              ) : (
                <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-900/50 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{s.job_title}</span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              s.status === 'completed'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                : 'bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                            }`}
                          >
                            {s.status === 'completed' ? 'Completed' : s.status === 'in_progress' ? 'In Progress' : 'Ready'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Code: {s.access_code || s.session_token.slice(0, 8)} · Questions: {s.total_questions || 0}
                          {s.report_summary ? ` · Score: ${s.report_summary.overall_score}%` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/candidate/interview/${encodeURIComponent(s.session_token)}`)}
                        className="btn-primary text-xs inline-flex items-center gap-1.5"
                      >
                        {s.status === 'completed' ? (
                          <>
                            <FileText className="h-3.5 w-3.5" /> View Transcript
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" /> {s.status === 'in_progress' ? 'Resume' : 'Start Interview'}
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
