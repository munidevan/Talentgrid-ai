import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  FileText,
  Play,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { api, uploadWithProgress } from '../lib/api';
import { Job, ResumeFile } from '../types';

export const BulkUploadPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>(searchParams.get('jobId') || '');
  const [existingResumes, setExistingResumes] = useState<ResumeFile[]>([]);

  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [startingScreen, setStartingScreen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [uploadResult, setUploadResult] = useState<{
    uploaded: Array<{ resume_id: string; filename: string; size_bytes: number; status: string }>;
    duplicates: Array<{ filename: string; reason: string }>;
    rejected: Array<{ filename: string; reason: string }>;
  } | null>(null);

  const loadData = async () => {
    try {
      const [jobsRes, resumesRes] = await Promise.all([api.listJobs(), api.listResumes()]);
      const jobList = jobsRes.jobs || [];
      setJobs(jobList);
      if (!selectedJobId && jobList.length > 0) {
        setSelectedJobId(jobList[0].id);
      }
      setExistingResumes(resumesRes.resumes || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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
      setError(`Skipped unsupported files: ${invalid.join(', ')}. Only PDF, DOCX, and ZIP are accepted.`);
    }

    setQueuedFiles((prev) => {
      const combined = [...prev, ...next];
      return combined.slice(0, 100);
    });
  };

  const handleUpload = async () => {
    if (queuedFiles.length === 0) return;
    setError(null);
    setUploading(true);
    setUploadPercent(0);
    try {
      const res = await uploadWithProgress(queuedFiles, setUploadPercent);
      setUploadResult(res);
      setQueuedFiles([]);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleStartScreening = async (resumeIds?: string[]) => {
    if (!selectedJobId) {
      setError('Please select a target job role before starting AI screening.');
      return;
    }
    setError(null);
    setStartingScreen(true);
    try {
      const res = await api.startScreening({
        job_id: selectedJobId,
        resume_ids: resumeIds,
      });
      navigate(`/screening?batchId=${res.batch_id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to launch screening');
    } finally {
      setStartingScreen(false);
    }
  };

  const handleDeleteResume = async (id: string) => {
    try {
      await api.deleteResume(id);
      setExistingResumes((prev) => prev.filter((r) => r.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900 dark:text-white">Bulk Resume Upload</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Upload PDF, DOCX, or ZIP archives (up to 100 resumes per batch) with automatic duplicate detection.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="enterprise-input w-64"
          >
            <option value="">Select Target Job...</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedJobId || existingResumes.length === 0 || startingScreen}
            onClick={() => handleStartScreening()}
            className="btn-primary whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            {startingScreen ? 'Starting...' : 'Screen All Resumes'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Drag & Drop Zone */}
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
        className={`enterprise-card cursor-pointer border-2 border-dashed p-10 text-center transition ${
          dragOver
            ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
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
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
          <UploadCloud className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-navy-900 dark:text-white">
          Drag and drop resumes or ZIP archives here
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Supports multiple <strong>.pdf</strong>, <strong>.docx</strong>, and <strong>.zip</strong> files • Max 100
          resumes per batch
        </p>
      </div>

      {/* Selected files queue */}
      {queuedFiles.length > 0 && (
        <div className="enterprise-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-navy-900 dark:text-white">
                Ready to Upload ({queuedFiles.length} file{queuedFiles.length > 1 ? 's' : ''})
              </h3>
              <p className="text-xs text-slate-500">Files are validated and checked for SHA-256 & text duplicates</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setQueuedFiles([])} className="btn-secondary">
                Clear Queue
              </button>
              <button type="button" disabled={uploading} onClick={handleUpload} className="btn-primary">
                <UploadCloud className="h-4 w-4" />
                {uploading ? `Uploading ${uploadPercent}%...` : 'Upload Batch'}
              </button>
            </div>
          </div>

          {uploading && (
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full bg-blue-600 transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          )}

          <div className="mt-4 grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {queuedFiles.map((file, idx) => (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {file.name.toLowerCase().endsWith('.zip') ? (
                    <FileArchive className="h-4 w-4 shrink-0 text-amber-500" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-blue-600" />
                  )}
                  <span className="truncate font-medium">{file.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="ml-2 text-slate-400 hover:text-rose-600"
                >
                  <XCircle className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upload Results Summary */}
      {uploadResult && (
        <div className="enterprise-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h3 className="text-base font-semibold text-navy-900 dark:text-white">Batch Upload Summary</h3>
            {uploadResult.uploaded.length > 0 && selectedJobId && (
              <button
                type="button"
                onClick={() => handleStartScreening(uploadResult.uploaded.map((u) => u.resume_id))}
                className="btn-primary"
              >
                <Play className="h-4 w-4" />
                Run AI Screening on {uploadResult.uploaded.length} Uploaded Resume(s)
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Uploaded ({uploadResult.uploaded.length})
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                Duplicates Skipped ({uploadResult.duplicates.length})
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900 dark:bg-rose-950/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
                <XCircle className="h-4 w-4" />
                Rejected ({uploadResult.rejected.length})
              </div>
            </div>
          </div>

          {(uploadResult.duplicates.length > 0 || uploadResult.rejected.length > 0) && (
            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
              {uploadResult.duplicates.map((d, i) => (
                <p key={`dup-${i}`}>
                  <strong>Duplicate:</strong> {d.filename} — {d.reason}
                </p>
              ))}
              {uploadResult.rejected.map((r, i) => (
                <p key={`rej-${i}`}>
                  <strong>Rejected:</strong> {r.filename} — {r.reason}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stored Resumes Table */}
      <div className="enterprise-card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">
            Uploaded Resume Repository ({existingResumes.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              <tr>
                <th className="px-6 py-3">Filename</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Parser</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {existingResumes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No resumes uploaded yet.
                  </td>
                </tr>
              ) : (
                existingResumes.map((r) => (
                  <tr key={r.id}>
                    <td className="px-6 py-3 font-medium">{r.filename}</td>
                    <td className="px-4 py-3 uppercase text-xs text-slate-500">{r.extension.replace('.', '')}</td>
                    <td className="px-4 py-3 tabular-nums text-xs text-slate-500">
                      {(r.size_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{r.parser_used || '-'}</td>
                    <td className="px-4 py-3 text-xs">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium dark:bg-slate-800">
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleDeleteResume(r.id)}
                        className="rounded p-1 text-slate-400 hover:text-rose-600"
                        title="Delete resume permanently"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
