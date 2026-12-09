import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Briefcase,
  Compass,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const ROLE_CARDS = [
  {
    key: 'hr',
    title: 'HR',
    badge: 'Recruiter & Hiring Teams',
    description:
      'Upload bulk resumes, search or create job roles, inspect explainable AI rankings, and manage shortlisted candidates.',
    cta: 'Continue as HR',
    to: '/login/hr',
    icon: Briefcase,
    accent:
      'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/60 dark:text-blue-400 dark:border-blue-900',
    btnClass: 'btn-primary w-full py-2.5',
  },
  {
    key: 'candidate',
    title: 'Candidate',
    badge: 'Applicants & Interviewees',
    description:
      'Sign in with your email or open your secure interview invitation link / access code to view your assigned interview.',
    cta: 'Continue as Candidate',
    to: '/login/candidate',
    icon: UserCheck,
    accent:
      'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-900',
    btnClass:
      'inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500',
  },
  {
    key: 'guest',
    title: 'Guest',
    badge: 'Read-Only Explorer',
    description:
      'Explore the platform overview, inspect a sample resume analysis breakdown, and preview an AI interview demo.',
    cta: 'Explore as Guest',
    to: '/guest',
    icon: Compass,
    accent:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    btnClass: 'btn-secondary w-full py-2.5',
  },
];

export const LandingPage: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();

  const workspaceLink = user?.role === 'candidate' ? '/candidate/home' : '/upload';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-800 text-white dark:bg-blue-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-navy-900 dark:text-white">
                HireRank AI
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <button
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user && (
              <Link to={workspaceLink} className="btn-primary">
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Role Selection Hero */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="mx-auto max-w-2xl text-center"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Explainable & Ethical Talent Intelligence
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-navy-900 dark:text-white sm:text-5xl">
            HireRank AI
          </h1>
          <p className="mt-3 text-lg font-medium text-blue-600 dark:text-blue-400 sm:text-xl">
            AI-Powered Recruitment &amp; Interview Platform
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:text-base">
            Select your role to continue. HR teams manage job roles and candidate screening, candidates join assigned
            interviews, and guests can explore a read-only product demo.
          </p>
        </motion.div>

        {/* Three Interactive Role Cards */}
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {ROLE_CARDS.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.key}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
                whileHover={{ y: -6, transition: { duration: 0.2 } }}
                className="enterprise-card flex flex-col justify-between p-7 transition-shadow hover:border-blue-300 hover:shadow-lg dark:hover:border-blue-800"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-xl border ${card.accent}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {card.badge}
                    </span>
                  </div>

                  <h2 className="mt-6 text-2xl font-bold tracking-tight text-navy-900 dark:text-white">
                    {card.title}
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {card.description}
                  </p>
                </div>

                <div className="mt-8">
                  <Link to={card.to} className={card.btnClass}>
                    {card.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </motion.div>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
        HireRank AI • AI-Powered Recruitment &amp; Interview Platform • Role-Based Access Control
      </footer>
    </div>
  );
};
