import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Eye,
  FileText,
  Mic,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTheme } from '../context/ThemeContext';
import { ScoreBadge } from '../components/StatusBadge';

export const GuestExplorePage: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const [data, setData] = useState<{
    read_only: boolean;
    product_overview: { name: string; tagline: string; highlights: string[] };
    sample_resume_analysis: any;
    sample_interview_demo: any;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getGuestPreview()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 px-4 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Role Selection
          </Link>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
              <Eye className="h-3.5 w-3.5" />
              Guest Read-Only Mode
            </span>
            <button
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
        {loading ? (
          <div className="space-y-4">
            <div className="enterprise-card h-40 animate-pulse" />
            <div className="enterprise-card h-64 animate-pulse" />
          </div>
        ) : error || !data ? (
          <div className="enterprise-card border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {error || 'Unable to load guest demonstration preview.'}
          </div>
        ) : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
            {/* Product Overview */}
            <section className="enterprise-card p-7">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div className="max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    <Compass className="h-4 w-4" />
                    Product Overview (Public Sample Data Only)
                  </div>
                  <h1 className="mt-2 text-2xl font-bold text-navy-900 dark:text-white sm:text-3xl">
                    {data.product_overview.name} — {data.product_overview.tagline}
                  </h1>
                  <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    {data.product_overview.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col">
                  <Link to="/login/hr" className="btn-primary">
                    Sign in as HR
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link to="/login/candidate" className="btn-secondary">
                    Sign in as Candidate
                  </Link>
                </div>
              </div>
            </section>

            {/* Two-Column Sample Demos */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Sample Resume Analysis */}
              <section className="enterprise-card space-y-4 p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-blue-600" />
                    <h2 className="text-base font-semibold">Sample Resume Analysis</h2>
                  </div>
                  <ScoreBadge score={data.sample_resume_analysis.match_score} />
                </div>

                <div className="rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
                  <p className="font-semibold text-navy-900 dark:text-white">
                    {data.sample_resume_analysis.candidate_label}
                  </p>
                  <p className="text-xs text-slate-500">
                    Target Role: {data.sample_resume_analysis.target_role} •{' '}
                    {data.sample_resume_analysis.domain_fit_label}
                  </p>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {data.sample_resume_analysis.summary}
                  </p>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">Matched Skills:</span>
                    {data.sample_resume_analysis.matched_skills.map((s: string) => (
                      <span
                        key={s}
                        className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="font-semibold text-rose-700 dark:text-rose-400">Skill Gap:</span>
                    {data.sample_resume_analysis.missing_required_skills.map((s: string) => (
                      <span
                        key={s}
                        className="rounded bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                  <p className="text-amber-700 dark:text-amber-300">
                    <strong>Unverified Info:</strong> {data.sample_resume_analysis.missing_information.join(', ')}
                  </p>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  {Object.entries(data.sample_resume_analysis.score_breakdown).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between">
                      <span className="capitalize text-slate-600 dark:text-slate-400">{k.replace(/_/g, ' ')}</span>
                      <span className="font-semibold tabular-nums">{String(v)}%</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Sample AI Interview Demo */}
              <section className="enterprise-card space-y-4 p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mic className="h-4 w-4 text-emerald-600" />
                    <h2 className="text-base font-semibold">Sample AI Interview Demonstration</h2>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Read-Only Transcript
                  </span>
                </div>

                <p className="text-xs text-slate-500">{data.sample_interview_demo.interviewer_persona}</p>

                <div className="space-y-3">
                  {data.sample_interview_demo.turns.map((t: any, idx: number) => (
                    <div
                      key={idx}
                      className={`rounded-lg border p-3.5 text-xs ${
                        t.speaker === 'AI Interviewer'
                          ? 'border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>{t.speaker}</span>
                        <span className="text-[10px] uppercase text-slate-500">{t.question_type}</span>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-300">{t.text}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-navy-900 dark:text-white">
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                    Evidence-Based Sample Rubric
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    • {data.sample_interview_demo.sample_evaluation_rubric.technical_relevance}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    • {data.sample_interview_demo.sample_evaluation_rubric.communication_clarity}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    • Protected attributes: {data.sample_interview_demo.sample_evaluation_rubric.protected_attributes_used}
                  </p>
                </div>
              </section>
            </div>
          </motion.div>
        )}
      </main>
    </div>
  );
};
