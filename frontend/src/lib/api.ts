const API_BASE = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? '/api/v1' : 'http://localhost:8000/api/v1');

export function getStoredToken(): string | null {
  return localStorage.getItem('hirerank_token');
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem('hirerank_token', token);
  } else {
    localStorage.removeItem('hirerank_token');
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

async function downloadBlob(path: string, fallbackFilename: string): Promise<void> {
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function uploadWithProgress(
  files: File[],
  onProgress: (percent: number) => void
): Promise<{
  uploaded: Array<{ resume_id: string; filename: string; size_bytes: number; status: string }>;
  duplicates: Array<{ filename: string; reason: string; existing_resume_id?: string }>;
  rejected: Array<{ filename: string; reason: string }>;
  summary: { uploaded_count: number; duplicate_count: number; rejected_count: number };
}> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/resumes/upload`);
    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Invalid server response'));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err.detail || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(formData);
  });
}

export const api = {
  // Auth
  register: (body: {
    full_name: string;
    email: string;
    password: string;
    company_name?: string;
    role_title?: string;
    role?: 'hr' | 'candidate';
  }) =>
    request<{
      access_token: string;
      token_type: string;
      user: any;
      company: any;
    }>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),

  login: (body: { email: string; password: string; expected_role?: 'hr' | 'candidate' }) =>
    request<{ access_token: string; user: any; company: any }>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),

  candidateInviteLogin: (body: { invite_code: string; email?: string; full_name?: string }) =>
    request<{ access_token: string; user: any; company: any; assigned_interview: any }>('/auth/candidate/invite-login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getCandidatePortal: () =>
    request<{ candidate: any; assigned_interview: any }>('/auth/candidate/portal'),

  getGuestPreview: () =>
    request<{
      read_only: boolean;
      product_overview: { name: string; tagline: string; highlights: string[] };
      sample_resume_analysis: any;
      sample_interview_demo: any;
    }>('/auth/guest/preview'),

  forgotPassword: (email: string) =>
    request<{ message: string; email?: string; reset_token?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (body: { new_password: string; token?: string; email?: string }) =>
    request<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMe: () => request<{ user: any; company: any }>('/auth/me'),
  updateMe: (body: Record<string, unknown>) =>
    request<{ user: any }>('/auth/me', { method: 'PUT', body: JSON.stringify(body) }),
  logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),

  // Company
  getCompany: () => request<any>('/companies/current'),
  updateCompany: (body: Record<string, unknown>) =>
    request<any>('/companies/current', { method: 'PUT', body: JSON.stringify(body) }),

  // Jobs
  getPredefinedRoles: () => request<{ roles: any[] }>('/jobs/predefined-roles'),
  extractJobRequirements: (body: { title?: string; description: string }) =>
    request<{
      required_skills: string[];
      optional_skills: string[];
      required_experience_years: number;
      education_requirements: string[];
      responsibilities: string[];
    }>('/jobs/extract-requirements', { method: 'POST', body: JSON.stringify(body) }),
  listJobs: () => request<{ jobs: any[] }>('/jobs'),
  getJob: (jobId: string) => request<any>(`/jobs/${jobId}`),
  createJob: (body: Record<string, unknown>) =>
    request<any>('/jobs', { method: 'POST', body: JSON.stringify(body) }),
  updateJob: (jobId: string, body: Record<string, unknown>) =>
    request<any>(`/jobs/${jobId}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteJob: (jobId: string) => request<{ message: string }>(`/jobs/${jobId}`, { method: 'DELETE' }),

  // Resumes
  listResumes: () => request<{ resumes: any[] }>('/resumes'),
  deleteResume: (resumeId: string) => request<{ message: string }>(`/resumes/${resumeId}`, { method: 'DELETE' }),
  downloadResume: (resumeId: string, filename = 'resume.pdf') =>
    downloadBlob(`/resumes/${resumeId}/download`, filename),

  // Screening
  startScreening: (body: { job_id: string; resume_ids?: string[]; weights?: any }) =>
    request<{ batch_id: string; status: string; total_count: number; job_title: string }>('/screening/start', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listBatches: () => request<{ batches: any[] }>('/screening/batches'),
  getBatchStatus: (batchId: string) => request<any>(`/screening/batches/${batchId}`),

  // Rankings
  getJobRankings: (jobId: string, params?: { status_filter?: string; min_score?: number; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status_filter) qs.set('status_filter', params.status_filter);
    if (params?.min_score !== undefined) qs.set('min_score', String(params.min_score));
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ job: any; rankings: any[]; blind_screening_mode: boolean }>(`/rankings/job/${jobId}${suffix}`);
  },
  recalculateRankings: (jobId: string, weights: any) =>
    request<{ job_id: string; weights: any; rankings: any[] }>(`/rankings/job/${jobId}/recalculate`, {
      method: 'POST',
      body: JSON.stringify({ weights }),
    }),
  overrideRank: (rankingId: string, override_rank: number, reason: string) =>
    request<{ message: string; rankings: any[] }>(`/rankings/${rankingId}/override`, {
      method: 'POST',
      body: JSON.stringify({ override_rank, reason }),
    }),
  compareResumeAcrossJobs: (candidate_id: string, job_ids?: string[]) =>
    request<{ candidate: any; job_matches: any[] }>('/rankings/compare-across-jobs', {
      method: 'POST',
      body: JSON.stringify({ candidate_id, job_ids }),
    }),

  // Candidates
  listCandidates: (params?: { status_filter?: string; search?: string; skill?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status_filter) qs.set('status_filter', params.status_filter);
    if (params?.search) qs.set('search', params.search);
    if (params?.skill) qs.set('skill', params.skill);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ candidates: any[] }>(`/candidates${suffix}`);
  },
  getCandidateDetail: (candidateId: string) => request<any>(`/candidates/${candidateId}`),
  compareCandidates: (job_id: string, candidate_ids: string[]) =>
    request<{ job: any; comparison: any[] }>('/candidates/compare', {
      method: 'POST',
      body: JSON.stringify({ job_id, candidate_ids }),
    }),
  recordDecision: (
    candidateId: string,
    body: { action: string; job_id?: string; status?: string; note?: string }
  ) => request<{ candidate: any; decision: any }>(`/candidates/${candidateId}/decisions`, {
    method: 'POST',
    body: JSON.stringify(body),
  }),
  deleteCandidate: (candidateId: string) =>
    request<{ message: string }>(`/candidates/${candidateId}`, { method: 'DELETE' }),

  // Reports & Analytics
  getDashboard: () => request<any>('/reports/dashboard'),
  getAuditLogs: () => request<{ audit_logs: any[] }>('/reports/audit-logs'),
  exportExcel: (jobId: string, jobTitle = 'Report') =>
    downloadBlob(`/reports/job/${jobId}/export/excel`, `HireRank_${jobTitle}.xlsx`),
  exportPdf: (jobId: string, jobTitle = 'Report') =>
    downloadBlob(`/reports/job/${jobId}/export/pdf`, `HireRank_${jobTitle}.pdf`),

  // AI Job Matching Search
  matchSearch: (body: {
    job_title?: string;
    predefined_role_key?: string;
    custom_description?: string;
    skills_filter?: string[];
    min_experience_years?: number;
    project_keyword?: string;
    semantic_query?: string;
  }) =>
    request<{ target_job: any; matches: any[] }>('/rankings/match-search', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // AI Voice Interviews (HR)
  createInterviewSession: (body: { candidate_id: string; job_id: string; max_questions?: number }) =>
    request<{ session: any; session_token: string; access_code: string; invite_path: string }>(
      '/interviews/sessions',
      { method: 'POST', body: JSON.stringify(body) }
    ),
  listInterviewSessions: (params?: { status_filter?: string; job_id?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status_filter) qs.set('status_filter', params.status_filter);
    if (params?.job_id) qs.set('job_id', params.job_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ sessions: any[] }>(`/interviews/sessions${suffix}`);
  },
  getInterviewSessionHr: (sessionId: string) =>
    request<{ session: any; report: any; invite_path: string }>(`/interviews/sessions/${sessionId}`),
  downloadInterviewPdf: (sessionId: string, candidateName = 'Candidate') =>
    downloadBlob(`/interviews/sessions/${sessionId}/pdf`, `InterviewReport_${candidateName}.pdf`),
  deleteInterviewSession: (sessionId: string) =>
    request<{ message: string }>(`/interviews/sessions/${sessionId}`, { method: 'DELETE' }),

  // AI Voice Interviews (Candidate & Secure Token Link)
  listMyCandidateInterviews: () =>
    request<{ sessions: any[] }>('/interviews/candidate/my-sessions'),
  candidateSelfStartInterview: (formData: FormData) =>
    request<{ session: any; session_token: string; job_match: any }>('/interviews/candidate/self-start', {
      method: 'POST',
      body: formData,
    }),
  getInterviewByToken: (token: string) => request<any>(`/interviews/access/${encodeURIComponent(token)}`),
  submitInterviewConsent: (token: string, body: { consented: boolean; voice_preference?: string }) =>
    request<any>(`/interviews/access/${encodeURIComponent(token)}/consent`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  submitInterviewAnswer: (
    token: string,
    body: { question_id: string; answer_text: string; skipped?: boolean }
  ) =>
    request<{ session: any; followup_added: boolean; completed: boolean }>(
      `/interviews/access/${encodeURIComponent(token)}/answer`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
};
