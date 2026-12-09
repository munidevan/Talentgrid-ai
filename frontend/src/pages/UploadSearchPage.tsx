import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Mic,
  Play,
  Search,
  Star,
  Trash2,
  UploadCloud,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api, uploadWithProgress } from '../lib/api';
import { ScoreBadge, StatusBadge } from '../components/StatusBadge';
import { Job, PredefinedRole, RankingItem, ResumeFile, ScreeningBatch } from '../types';

export const UploadSearchPage: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Jobs & Search State
  const [jobs, setJobs] = useState<Job[]>([]);
  const [predefinedRoles, setPredefinedRoles] = useState<PredefinedRole[]>([]);
  const [jobQuery, setJobQuery] = useState('');
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [creatingJob, setCreatingJob] = useState(false);

  // Upload & Resumes State
  const [existingResumes, setExistingResumes] = useState<ResumeFile[]>([]);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadResult, setUploadResult] = useState<{
    uploaded: Array<{ resume_id: string; filename: string; size_bytes: number; status: string }>;
    duplicates: Array<{ filename: string; reason: string }>;
    rejected: Array<{ filename: string; reason: string }>;
  } | null>(null);

  // Screening & Rankings State
  const [activeBatch, setActiveBatch] = useState<ScreeningBatch | null>(null);
  const [rankings, setRankings] = useState<RankingItem[]>([]);
  const [startingScreen, setStartingScreen] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [invitingCandId, setInvitingCandId] = useState<string | null>(null);
  const [inviteBanner, setInviteBanner] = useState<{
    candidateName: string;
    link: string;
    accessCode: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const selectedJob = jobs.find((j) => j.id === selectedJobId) || null;

  const loadWorkspace = async () => {
    try {
      const [jobsRes, rolesRes, resumesRes] = await Promise.all([
        api.listJobs(),
        api.getPredefinedRoles(),
        api.listResumes(),
      ]);
      const jobList: Job[] = jobsRes.jobs || [];
      setJobs(jobList);
      setPredefinedRoles(rolesRes.roles || []);
      setExistingResumes(resumesRes.resumes || []);
      if (!selectedJobId && jobList.length > 0) {
        setSelectedJobId(jobList[0].id);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, []);

  const loadRankings = async (jid: string) => {
    if (!jid) {
      setRankings([]);
      return;
    }
    try {
      const res = await api.getJobRankings(jid, { search: candidateSearch });
      setRankings(res.rankings || []);
    } catch {
      setRankings([]);
    }
  };

  useEffect(() => {
    if (selectedJobId) {
      loadRankings(selectedJobId);
    }
  }, [selectedJobId]);

  // Poll active batch until completed
  useEffect(() => {
    if (!activeBatch || (activeBatch.status !== 'queued' && activeBatch.status !== 'processing')) return;
    const timer = setInterval(async () => {
      try {
        const updated = await api.getBatchStatus(activeBatch.id);
        setActiveBatch(updated);
        if (updated.status === 'completed' || updated.status === 'failed') {
          await loadRankings(updated.job_id);
          await loadWorkspace();
        }
      } catch {
        // ignore transient poll error
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeBatch]);

  const handleSelectPredefinedRole = async (role: PredefinedRole) => {
    setError(null);
    const existing = jobs.find((j) => j.predefined_role_key === role.key || j.title.toLowerCase() === role.title.toLowerCase());
    if (existing) {
      setSelectedJobId(existing.id);
      return;
    }
    setCreatingJob(true);
    try {
      const created = await api.createJob({
        title: role.title,
        role_type: 'predefined',
        predefined_role_key: role.key,
        department: role.department,
        description: role.description,
        required_skills: role.required_skills,
        optional_skills: role.optional_skills,
        required_experience_years: role.required_experience_years,
        education_requirements: role.education_requirements,
        responsibilities: role.responsibilities,
      });
      await loadWorkspace();
      setSelectedJobId(created.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreatingJob(false);
    }
  };


  const addFiles = (incoming: FileList | File[]) => {
    setError(null);
    const validExt = ['.pdf', '.docx', '.zip'];
    const next: File[] = [];
    const invalid: string[] = [];
    Array.from(incoming).forEach((f) => {
      const lower = f.name.toLowerCase();
      if (validExt.some((ext) => lower.endsWith(ext))) {
        next.push(f);
      } else {
        invalid.push(f.name);
      }
    });
    if (invalid.length > 0) {
      setError(`Skipped unsupported files: ${invalid.join(', ')}. Only PDF, DOCX, and ZIP are supported.`);
    }
    setQueuedFiles((prev) => [...prev, ...next].slice(0, 100));
  };

  const handleUploadAndOptionallyScreen = async (autoScreen: boolean) => {
    if (queuedFiles.length === 0) return;
    if (autoScreen && !selectedJobId) {
      setError('Select or search a job role first before screening.');
      return;
    }
    setError(null);
    setUploading(true);
    setUploadPercent(0);
    try {
      const res = await uploadWithProgress(queuedFiles, setUploadPercent);
      setUploadResult(res);
      setQueuedFiles([]);
      await loadWorkspace();
      const targetIds = [
        ...res.uploaded.map((u) => u.resume_id),
        ...res.duplicates
          .map((d) => d.existing_resume_id)
          .filter((id): id is string => Boolean(id)),
      ];
      if (autoScreen && selectedJobId && targetIds.length > 0) {
        const batch = await api.startScreening({
          job_id: selectedJobId,
          resume_ids: targetIds,
        });
        const status = await api.getBatchStatus(batch.batch_id);
        setActiveBatch(status);
        if (status.status === 'completed') {
          await loadRankings(selectedJobId);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleScreenAllResumes = async () => {
    if (!selectedJobId) {
      setError('Select a job role first.');
      return;
    }
    setError(null);
    setStartingScreen(true);
    try {
      const batch = await api.startScreening({ job_id: selectedJobId });
      const status = await api.getBatchStatus(batch.batch_id);
      setActiveBatch(status);
      if (status.status === 'completed') {
        await loadRankings(selectedJobId);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setStartingScreen(false);
    }
  };

  const handleDecision = async (candidateId: string, action: 'shortlist' | 'mark_for_review' | 'reject') => {
    try {
      await api.recordDecision(candidateId, { action, job_id: selectedJobId });
      await loadRankings(selectedJobId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteResume = async (resumeId: string) => {
    try {
      await api.deleteResume(resumeId);
      await loadWorkspace();
      if (selectedJobId) await loadRankings(selectedJobId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleInviteVoiceInterview = async (candidateId: string, candidateName: string) => {
    if (!selectedJobId) {
      setError('Select a job role first before inviting a candidate to a voice interview.');
      return;
    }
    setError(null);
    setInvitingCandId(candidateId);
    try {
      const res = await api.createInterviewSession({
        candidate_id: candidateId,
        job_id: selectedJobId,
        max_questions: 5,
      });
      const fullLink = `${window.location.origin}${res.invite_path}`;
      setInviteBanner({
        candidateName,
        link: fullLink,
        accessCode: res.access_code,
      });
      setCopiedInvite(false);
    } catch (err: any) {
      setError(err.message || 'Could not create voice interview session.');
    } finally {
      setInvitingCandId(null);
    }
  };

  const filteredJobs = jobs.filter((j) =>
    `${j.title} ${j.department} ${j.required_skills.join(' ')}`.toLowerCase().includes(jobQuery.toLowerCase())
  );
  const filteredPredefined = predefinedRoles.filter((r) =>
    `${r.title} ${r.department} ${r.required_skills.join(' ')}`.toLowerCase().includes(jobQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
            Upload Resume & Search Job
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search or create a job role, upload resumes in bulk (PDF/DOCX/ZIP), and shortlist top AI-ranked candidates.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}


      {inviteBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold">
                Voice Interview Link Ready for {inviteBanner.candidateName}
              </p>
              <p className="mt-0.5 break-all">
                Link: <strong>{inviteBanner.link}</strong> · Access Code: <strong>{inviteBanner.accessCode}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(inviteBanner.link);
                  setCopiedInvite(true);
                }}
                className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedInvite ? 'Copied!' : 'Copy Link'}
              </button>
            </div>
          </div>
        </div>
      )}

      <>


      {/* Top Two-Column Workspace: Search Job + Upload Resumes */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Search Job */}
        <div className="enterprise-card flex flex-col justify-between space-y-4 p-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-blue-600" />
                <h2 className="text-base font-semibold text-navy-900 dark:text-white">1. Search & Select Job Role</h2>
              </div>
              {selectedJob && (
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  Selected: {selectedJob.title}
                </span>
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={jobQuery}
                onChange={(e) => setJobQuery(e.target.value)}
                placeholder="Search job title or skill (e.g. Python, AI Engineer, React)..."
                className="enterprise-input pl-9"
              />
            </div>

            {filteredJobs.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Your Active Jobs ({filteredJobs.length})
                </p>
                <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                  {filteredJobs.map((j) => {
                    const active = j.id === selectedJobId;
                    return (
                      <button
                        key={j.id}
                        type="button"
                        onClick={() => setSelectedJobId(j.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        {j.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Predefined Job Roles ({filteredPredefined.length})
              </p>
              <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                {filteredPredefined.map((role) => {
                  const isActive =
                    selectedJob?.predefined_role_key === role.key ||
                    selectedJob?.title.toLowerCase() === role.title.toLowerCase();
                  return (
                    <button
                      key={role.key}
                      type="button"
                      disabled={creatingJob}
                      onClick={() => handleSelectPredefinedRole(role)}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                        isActive
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <span className="truncate">{role.title}</span>
                      {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {selectedJob && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
              <p className="font-semibold text-navy-900 dark:text-white">
                {selectedJob.title} • {selectedJob.required_experience_years}+ yrs exp
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {selectedJob.required_skills.map((s) => (
                  <span
                    key={s}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Bulk Resume Upload */}
        <div className="enterprise-card flex flex-col justify-between space-y-4 p-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UploadCloud className="h-4 w-4 text-blue-600" />
                <h2 className="text-base font-semibold text-navy-900 dark:text-white">2. Upload Resumes</h2>
              </div>
              <span className="text-xs text-slate-500">{existingResumes.length} stored</span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-7 text-center transition ${
                dragOver
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-300 hover:border-blue-400 dark:border-slate-700'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.zip"
                className="hidden"
                onChange={(e) => e.target.files && addFiles(e.target.files)}
              />
              <UploadCloud className="mx-auto h-8 w-8 text-blue-600" />
              <p className="mt-2 text-sm font-semibold text-navy-900 dark:text-white">
                Drop PDF, DOCX, or ZIP files here (up to 100)
              </p>
              <p className="mt-1 text-xs text-slate-500">Click to browse files • Duplicate resumes auto-detected</p>
            </div>

            {queuedFiles.length > 0 && (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{queuedFiles.length} file(s) ready</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => handleUploadAndOptionallyScreen(false)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Upload Only
                    </button>
                    <button
                      type="button"
                      disabled={uploading || !selectedJobId}
                      onClick={() => handleUploadAndOptionallyScreen(true)}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {uploading ? `Uploading ${uploadPercent}%...` : 'Upload & Screen'}
                    </button>
                  </div>
                </div>

                {uploading && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${uploadPercent}%` }} />
                  </div>
                )}

                <div className="max-h-28 space-y-1 overflow-y-auto">
                  {queuedFiles.map((f, idx) => (
                    <div key={`${f.name}-${idx}`} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 truncate">
                        {f.name.toLowerCase().endsWith('.zip') ? (
                          <FileArchive className="h-3.5 w-3.5 text-amber-500" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-blue-600" />
                        )}
                        {f.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {uploadResult && (
              <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {uploadResult.uploaded.length} uploaded
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {uploadResult.duplicates.length} duplicates skipped
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-rose-700 dark:text-rose-400">
                  <XCircle className="h-3.5 w-3.5" />
                  {uploadResult.rejected.length} rejected
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="max-h-24 flex-1 overflow-y-auto text-xs text-slate-500">
              {existingResumes.length === 0 ? (
                'No resumes uploaded yet.'
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {existingResumes.slice(0, 8).map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] dark:border-slate-700"
                    >
                      {r.filename}
                      <button
                        type="button"
                        onClick={() => handleDeleteResume(r.id)}
                        className="text-slate-400 hover:text-rose-600"
                        title="Delete resume"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {existingResumes.length > 8 && <span>+{existingResumes.length - 8} more</span>}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!selectedJobId || existingResumes.length === 0 || startingScreen}
              onClick={handleScreenAllResumes}
              className="btn-primary whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              {startingScreen ? 'Screening...' : `Screen All (${existingResumes.length})`}
            </button>
          </div>
        </div>
      </div>

      {/* Live Screening Progress Strip */}
      {activeBatch && (
        <div className="enterprise-card p-4">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>
              AI Screening Batch ({activeBatch.job_title}): {activeBatch.status.toUpperCase()}
            </span>
            <span>
              {activeBatch.processed_count}/{activeBatch.total_count} analyzed
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full bg-blue-600 transition-all"
              style={{
                width: `${Math.round(
                  ((activeBatch.processed_count + activeBatch.failed_count) /
                    Math.max(1, activeBatch.total_count)) *
                    100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Ranked Candidates Output */}
      <div className="enterprise-card p-6">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-navy-900 dark:text-white">
              AI Ranked Candidates {selectedJob ? `— ${selectedJob.title}` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              Highest matching candidates appear first. Shortlist top candidates to move them to your Shortlisted page.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (selectedJobId) loadRankings(selectedJobId);
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={candidateSearch}
                onChange={(e) => setCandidateSearch(e.target.value)}
                placeholder="Filter ranked candidates..."
                className="enterprise-input w-48 py-1.5 text-xs"
              />
              <button type="submit" className="btn-secondary px-3 py-1.5 text-xs">
                Search
              </button>
            </form>

            {selectedJobId && rankings.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => api.exportExcel(selectedJobId, selectedJob?.title)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() => api.exportPdf(selectedJobId, selectedJob?.title)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <FileText className="h-3.5 w-3.5 text-rose-600" />
                  PDF
                </button>
              </>
            )}
          </div>
        </div>

        {rankings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800">
            Select a job role above, upload resumes, and click <strong>Upload & Screen</strong> or{' '}
            <strong>Screen All</strong> to see ranked candidates here.
          </div>
        ) : (
          <div className="space-y-3">
            {rankings.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-300 dark:border-slate-800 dark:hover:border-blue-800"
              >
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white dark:bg-blue-600">
                      #{r.rank}
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/candidates/${r.candidate_id}`}
                          className="text-base font-semibold text-navy-900 hover:text-blue-600 dark:text-white"
                        >
                          {r.candidate_name}
                        </Link>
                        <ScoreBadge score={r.match_score} />
                        <StatusBadge status={r.hr_status} />
                        {r.domain_fit_label && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                              r.domain_fit_label.startsWith('Strong')
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : r.domain_fit_label.startsWith('Partial')
                                ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                            }`}
                          >
                            {r.domain_fit_label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {r.candidate_email || 'Email not mentioned'} • Exp:{' '}
                        {r.total_experience_years != null ? `${r.total_experience_years} yrs` : 'Unverified'} • Edu:{' '}
                        {r.education_summary}
                      </p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{r.explanation}</p>
                      <div className="flex flex-wrap gap-2 pt-1 text-xs">
                        {r.matched_skills.map((s) => (
                          <span
                            key={s}
                            className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            {s}
                          </span>
                        ))}
                        {r.missing_required_skills.map((s) => (
                          <span
                            key={s}
                            className="rounded bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                          >
                            Gap: {s}
                          </span>
                        ))}
                      </div>
                      {r.missing_information.length > 0 && (
                        <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          Unverified: {r.missing_information.join(' • ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDecision(r.candidate_id, 'shortlist')}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      <Star className="h-3.5 w-3.5" />
                      Shortlist
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(r.candidate_id, 'mark_for_review')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Review
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(r.candidate_id, 'reject')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={invitingCandId === r.candidate_id}
                      onClick={() => handleInviteVoiceInterview(r.candidate_id, r.candidate_name)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      {invitingCandId === r.candidate_id ? 'Creating...' : 'Invite Voice AI'}
                    </button>
                    <button
                      type="button"
                      onClick={() => api.downloadResume(r.resume_id, `${r.candidate_name}.pdf`)}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <Link to={`/candidates/${r.candidate_id}`} className="btn-primary px-2.5 py-1.5 text-xs">
                      Details
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
        </>
    </div>
  );
};
