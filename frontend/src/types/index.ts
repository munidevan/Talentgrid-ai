export interface ScoringWeights {
  technical_skills: number;
  relevant_experience: number;
  project_experience: number;
  education_requirements: number;
  job_description_relevance: number;
}

export type UserRole = 'hr' | 'candidate';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  role_title: string;
  company_id: string;
  invite_code?: string | null;
  phone?: string | null;
  theme_preference?: 'light' | 'dark' | 'system';
  auth_provider?: string;
  created_at?: string;
}

export interface Company {
  id: string;
  name: string;
  industry?: string;
  size?: string;
  website?: string;
  location?: string;
  retention_days?: number;
  blind_screening_mode?: boolean;
  default_weights?: ScoringWeights;
  created_at?: string;
  updated_at?: string;
}

export interface PredefinedRole {
  key: string;
  title: string;
  department: string;
  required_experience_years: number;
  required_skills: string[];
  optional_skills: string[];
  education_requirements: string[];
  responsibilities: string[];
  description: string;
}

export interface Job {
  id: string;
  company_id: string;
  title: string;
  role_type: 'predefined' | 'custom';
  predefined_role_key?: string | null;
  department: string;
  location: string;
  employment_type: string;
  description: string;
  required_skills: string[];
  optional_skills: string[];
  required_experience_years: number;
  education_requirements: string[];
  responsibilities: string[];
  weights: ScoringWeights;
  status: 'open' | 'paused' | 'closed';
  candidates_count?: number;
  shortlisted_count?: number;
  average_score?: number;
  created_at: string;
  updated_at: string;
}

export interface ResumeFile {
  id: string;
  filename: string;
  extension: string;
  size_bytes: number;
  status: string;
  parser_used?: string;
  candidate_id?: string;
  text_length?: number;
  error_message?: string | null;
  created_at: string;
}

export type CandidateStatus = 'pending_review' | 'shortlisted' | 'in_review' | 'rejected' | 'hired';

export interface CandidateNote {
  id: string;
  author_email: string;
  author_name: string;
  text: string;
  action: string;
  created_at: string;
}

export interface Candidate {
  id: string;
  company_id: string;
  resume_id: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedin?: string | null;
  github?: string | null;
  languages: string[];
  technical_skills: string[];
  education: Array<{ degree: string; details: string; year?: string }>;
  work_experience: Array<{ summary: string }>;
  total_experience_years?: number | null;
  projects: Array<{ title_or_summary: string; skills: string[] }>;
  certifications: string[];
  missing_information: string[];
  summary: string;
  hr_status: CandidateStatus;
  notes: CandidateNote[];
  best_ranking?: RankingItem;
  created_at?: string;
  updated_at?: string;
}

export interface ScoreBreakdown {
  technical_skills: number;
  relevant_experience: number;
  project_experience: number;
  education_requirements: number;
  job_description_relevance: number;
}

export interface RankingItem {
  id: string;
  job_id: string;
  job_title: string;
  candidate_id: string;
  candidate_name: string;
  candidate_email?: string | null;
  resume_id: string;
  rank: number;
  ai_rank: number;
  match_score: number;
  domain_fit_label?: string;
  best_fit_role?: string;
  score_breakdown: ScoreBreakdown;
  weights_used: ScoringWeights;
  matched_skills: string[];
  matched_optional_skills: string[];
  missing_required_skills: string[];
  missing_information: string[];
  similarity_engine: string;
  explanation: string;
  total_experience_years?: number | null;
  education_summary: string;
  hr_status: CandidateStatus;
  hr_override_rank?: number | null;
  hr_override_reason?: string | null;
}

export interface ScreeningBatch {
  id: string;
  job_id: string;
  job_title: string;
  total_count: number;
  processed_count: number;
  failed_count: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  items: Array<{
    resume_id: string;
    filename?: string;
    candidate_id?: string;
    candidate_name?: string;
    match_score?: number;
    status: string;
    error?: string;
  }>;
  created_at: string;
  completed_at?: string;
}

export interface AuditLogEntry {
  id: string;
  actor_email: string;
  action: string;
  resource_type: string;
  resource_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DashboardData {
  metrics: {
    total_resumes: number;
    total_jobs: number;
    candidates_analyzed: number;
    shortlisted_candidates: number;
    in_review_candidates: number;
    rejected_candidates: number;
    pending_analysis: number;
  };
  job_stats: Array<{
    job_id: string;
    title: string;
    department: string;
    status: string;
    candidates_count: number;
    shortlisted_count: number;
    average_score: number;
    top_score: number;
  }>;
  score_distribution: Array<{ range: string; count: number }>;
  top_skills: Array<{ skill: string; count: number }>;
  recent_activities: AuditLogEntry[];
  database_mode: string;
}

export interface InterviewQuestion {
  id: string;
  order: number;
  category: string;
  question: string;
  expected_keywords?: string[];
  evidence_source?: string;
  is_followup?: boolean;
}

export interface InterviewTranscriptItem {
  question_id: string;
  category: string;
  question: string;
  answer: string;
  skipped: boolean;
  answered_at: string;
  evaluation?: {
    scores?: Record<string, number>;
    matched_terms?: string[];
    feedback?: string;
  };
}

export interface InterviewReport {
  id?: string;
  session_id?: string;
  technical_answer_relevance: number;
  technical_knowledge: number;
  problem_solving_explanation: number;
  project_understanding: number;
  communication_clarity: number;
  overall_score: number;
  answered_count: number;
  skipped_count: number;
  job_competency_evidence: string[];
  strengths: string[];
  areas_for_improvement: string[];
  suggested_learning_topics: string[];
  hr_recommendation_note: string;
  created_at?: string;
}

export interface InterviewSession {
  id: string;
  session_token: string;
  access_code?: string;
  candidate_id?: string;
  candidate_name: string;
  candidate_email?: string;
  job_id?: string;
  job_title: string;
  company_name?: string;
  status: 'pending' | 'in_progress' | 'completed';
  consent_given: boolean;
  consent_at?: string;
  voice_preference?: string;
  current_question_index: number;
  total_questions?: number;
  current_question?: InterviewQuestion | null;
  questions?: InterviewQuestion[];
  transcript: InterviewTranscriptItem[];
  invite_path?: string;
  created_at?: string;
  completed_at?: string;
  report?: InterviewReport | null;
  report_summary?: {
    overall_score: number;
    strengths: string[];
    suggested_learning_topics: string[];
    hr_recommendation_note: string;
  } | null;
}

export interface JobMatchResult {
  candidate_id: string | null;
  resume_id: string;
  candidate_name: string;
  candidate_email?: string | null;
  job_title: string;
  match_percentage: number;
  semantic_relevance?: number | null;
  domain_fit_label?: string;
  matching_skills: string[];
  missing_required_skills: string[];
  missing_information: string[];
  relevant_projects: string[];
  experience_relevance: number;
  total_experience_years?: number | null;
  match_explanation: string;
}
