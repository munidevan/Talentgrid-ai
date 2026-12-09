import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  FemaleVoiceOption,
  MicSessionController,
  getFemaleEnglishVoices,
  isSttSupported,
  isTtsSupported,
  speakFemaleEnglish,
  startSpeechCapture,
  stopSpeaking,
  testMicrophonePermission,
} from '../lib/voiceEngine';
import type { InterviewSession } from '../types';

interface Props {
  candidatePortalMode?: boolean;
}

export const VoiceInterviewPage: React.FC<Props> = ({ candidatePortalMode = false }) => {
  const { token = '' } = useParams<{ token: string }>();
  const navigate = useNavigate();

  const [session, setSession] = useState<InterviewSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Consent & Voice Setup
  const [consented, setConsented] = useState(false);
  const [voices, setVoices] = useState<FemaleVoiceOption[]>([]);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [micTestedOk, setMicTestedOk] = useState<boolean | null>(null);
  const [micStatusMsg, setMicStatusMsg] = useState('');
  const [submittingConsent, setSubmittingConsent] = useState(false);

  // Active Voice Interview State
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [answerDraft, setAnswerDraft] = useState('');
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [followupBanner, setFollowupBanner] = useState('');

  const micCtrlRef = useRef<MicSessionController | null>(null);
  const lastSpokenQIdRef = useRef<string>('');

  const loadSession = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.getInterviewByToken(token);
      setSession(data);
      if (data.voice_preference) {
        setSelectedVoice(data.voice_preference);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load interview session.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Discover female English browser voices
  useEffect(() => {
    const syncVoices = () => {
      const opts = getFemaleEnglishVoices();
      setVoices(opts);
      if (opts.length && !selectedVoice) {
        setSelectedVoice(opts[0].name);
      }
    };
    syncVoices();
    if (isTtsSupported()) {
      window.speechSynthesis.onvoiceschanged = syncVoices;
    }
    return () => {
      stopSpeaking();
      micCtrlRef.current?.stop();
    };
  }, [selectedVoice]);

  const speakCurrentQuestion = useCallback(
    (questionText: string) => {
      if (!questionText) return;
      setVoiceError('');
      speakFemaleEnglish(questionText, selectedVoice, {
        onStart: () => setAiSpeaking(true),
        onEnd: () => setAiSpeaking(false),
        onError: (msg) => setVoiceError(msg),
      });
    },
    [selectedVoice]
  );

  // Auto-speak each new question after consent is given
  useEffect(() => {
    if (
      session &&
      session.consent_given &&
      session.status !== 'completed' &&
      session.current_question &&
      session.current_question.id !== lastSpokenQIdRef.current
    ) {
      lastSpokenQIdRef.current = session.current_question.id;
      const timer = setTimeout(() => {
        speakCurrentQuestion(session.current_question!.question);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [session, speakCurrentQuestion]);

  const handleTestMic = async () => {
    setMicStatusMsg('');
    const res = await testMicrophonePermission();
    if (res.ok && res.stream) {
      res.stream.getTracks().forEach((t) => t.stop());
      setMicTestedOk(true);
      setMicStatusMsg('Microphone access granted and ready.');
    } else {
      setMicTestedOk(false);
      setMicStatusMsg(res.error || 'Microphone test failed.');
    }
  };

  const handleSampleVoice = () => {
    speakCurrentQuestion(
      `Hello ${session?.candidate_name || 'there'}. I am your HireRank AI interviewer. Let's begin whenever you're ready.`
    );
  };

  const handleConfirmConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consented) {
      setError('Please check the consent box before starting your voice interview.');
      return;
    }
    setSubmittingConsent(true);
    setError('');
    try {
      const updated = await api.submitInterviewConsent(token, {
        consented: true,
        voice_preference: selectedVoice || undefined,
      });
      setSession(updated);
    } catch (err: any) {
      setError(err?.message || 'Could not record consent.');
    } finally {
      setSubmittingConsent(false);
    }
  };

  const handleStartListening = () => {
    if (listening) {
      micCtrlRef.current?.stop();
      setListening(false);
      return;
    }
    stopSpeaking();
    setVoiceError('');
    setInterimText('');
    const baseText = answerDraft.trim();
    setListening(true);
    micCtrlRef.current = startSpeechCapture({
      onTranscriptUpdate: (finalChunk, interim) => {
        setAnswerDraft([baseText, finalChunk].filter(Boolean).join(' ').trim());
        setInterimText(interim);
      },
      onVolumeLevel: (lvl) => setMicLevel(lvl),
      onError: (msg) => setVoiceError(msg),
      onEnd: () => {
        setListening(false);
        setInterimText('');
        setMicLevel(0);
      },
    });
  };

  const handleSubmitAnswer = async (skipped = false) => {
    if (!session?.current_question) return;
    if (!skipped && !answerDraft.trim()) {
      setVoiceError('Please speak your response using the microphone (or type below), or click Skip Question.');
      return;
    }
    micCtrlRef.current?.stop();
    stopSpeaking();
    setListening(false);
    setSubmittingAnswer(true);
    setVoiceError('');
    setFollowupBanner('');

    try {
      const res = await api.submitInterviewAnswer(token, {
        question_id: session.current_question.id,
        answer_text: skipped ? '' : answerDraft.trim(),
        skipped,
      });
      setAnswerDraft('');
      setInterimText('');
      setSession(res.session);
      if (res.followup_added) {
        setFollowupBanner('AI Interviewer asked a dynamic follow-up question based on your response.');
      }
      if (res.completed) {
        speakCurrentQuestion(
          'Thank you for completing your voice interview. Your responses and rubric assessment are now ready for HR review.'
        );
      }
    } catch (err: any) {
      setVoiceError(err?.message || 'Failed to submit response.');
    } finally {
      setSubmittingAnswer(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-navy-950 flex items-center justify-center p-6">
        <div className="card p-8 text-center max-w-md w-full">
          <div className="h-10 w-10 mx-auto rounded-full border-4 border-brand-500 border-t-transparent animate-spin mb-4" />
          <p className="text-sm text-slate-600 dark:text-slate-300">Loading your AI Voice Interview session...</p>
        </div>
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-navy-950 flex items-center justify-center p-6">
        <div className="card p-8 max-w-md w-full text-center space-y-4">
          <AlertTriangle className="h-10 w-10 text-red-500 mx-auto" />
          <h2 className="text-lg font-bold text-navy-900 dark:text-white">Interview Unavailable</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
          <button
            type="button"
            onClick={() => navigate(candidatePortalMode ? '/candidate/home' : '/')}
            className="btn-secondary inline-flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" /> Return
          </button>
        </div>
      </div>
    );
  }

  if (!session) return null;

  const totalQ = session.total_questions || 1;
  const completedCount = session.status === 'completed' ? totalQ : Math.min(session.current_question_index, totalQ);
  const progressPct = Math.round((completedCount / totalQ) * 100);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-navy-950 text-navy-900 dark:text-slate-100">
      <header className="bg-white dark:bg-navy-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-brand-600 text-white flex items-center justify-center">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold">HireRank AI — Female Voice Interviewer</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {session.job_title} · {session.company_name || 'HireRank Partner'} · Candidate: {session.candidate_name}
              </p>
            </div>
          </div>
          {candidatePortalMode && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                micCtrlRef.current?.stop();
                navigate('/candidate/home');
              }}
              className="btn-secondary text-xs inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Candidate Portal
            </button>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Progress Bar */}
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium mb-2">
            <span>
              {session.status === 'completed'
                ? 'Interview Completed'
                : `Question ${Math.min(session.current_question_index + 1, totalQ)} of ${totalQ}`}
            </span>
            <span className="text-brand-600 dark:text-brand-400">{progressPct}% Complete</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-navy-800 overflow-hidden">
            <div
              className="h-full bg-brand-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Step 1: Consent & Voice/Mic Setup */}
        {!session.consent_given && session.status !== 'completed' && (
          <form onSubmit={handleConfirmConsent} className="card p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-bold">Voice Recording Consent & Audio Check</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  Your interview questions are personalized strictly from the skills, projects, and experience in your uploaded resume for <strong>{session.job_title}</strong>.
                  Assessment is rubric-based and never evaluates protected attributes or accent. HR makes all final hiring decisions.
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-900/50 space-y-2.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Female English Interviewer Voice
                </label>
                <select
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="input-field text-sm"
                >
                  {voices.length === 0 ? (
                    <option value="">Default Browser English Female Voice</option>
                  ) : (
                    voices.map((v) => (
                      <option key={v.voiceURI} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={handleSampleVoice}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Preview Female Voice
                </button>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-900/50 space-y-2.5">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Microphone & Speech Recognition
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestMic}
                    className="btn-secondary text-xs inline-flex items-center gap-1.5"
                  >
                    <Mic className="h-3.5 w-3.5" /> Test Microphone Access
                  </button>
                  {micTestedOk === true && (
                    <span className="text-xs text-emerald-600 font-medium inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                    </span>
                  )}
                </div>
                {micStatusMsg && (
                  <p className={`text-xs ${micTestedOk ? 'text-emerald-600' : 'text-amber-600'}`}>{micStatusMsg}</p>
                )}
                {!isSttSupported() && (
                  <p className="text-xs text-amber-600">
                    Speech-to-text works best in Chrome or Edge; typed fallback stays available.
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-xl border border-brand-200 dark:border-brand-800/60 bg-brand-50/50 dark:bg-brand-900/10 cursor-pointer">
              <input
                type="checkbox"
                checked={consented}
                onChange={(e) => setConsented(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              <span className="text-sm text-navy-900 dark:text-slate-200">
                I consent to microphone speech-to-text transcription and AI evaluation of my interview answers for this recruitment assessment.
              </span>
            </label>

            <button
              type="submit"
              disabled={submittingConsent || !consented}
              className="btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2"
            >
              <Sparkles className="h-4 w-4" />
              {submittingConsent ? 'Starting Interview...' : 'Begin AI Voice Interview'}
            </button>
          </form>
        )}

        {/* Step 2: Active AI Female Voice Interview Room */}
        {session.consent_given && session.status !== 'completed' && session.current_question && (
          <div className="space-y-5">
            {followupBanner && (
              <div className="p-3 rounded-lg bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 text-xs text-brand-700 dark:text-brand-300 flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>{followupBanner}</span>
              </div>
            )}

            <div className="card p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`h-12 w-12 rounded-full flex items-center justify-center transition-all ${
                      aiSpeaking
                        ? 'bg-brand-600 text-white ring-4 ring-brand-500/30 animate-pulse'
                        : 'bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400'
                    }`}
                  >
                    {aiSpeaking ? <Volume2 className="h-6 w-6" /> : <Radio className="h-6 w-6" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300">
                        {session.current_question.category}
                      </span>
                      {session.current_question.is_followup && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                          Dynamic Follow-Up
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {aiSpeaking ? 'AI Interviewer is speaking...' : 'AI Interviewer is ready for your response'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => speakCurrentQuestion(session.current_question!.question)}
                    className="btn-secondary text-xs inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Repeat Question
                  </button>
                  {aiSpeaking && (
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeaking();
                        setAiSpeaking(false);
                      }}
                      className="btn-secondary text-xs inline-flex items-center gap-1.5"
                    >
                      <VolumeX className="h-3.5 w-3.5" /> Mute
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800">
                <p className="text-base sm:text-lg font-medium leading-relaxed text-navy-900 dark:text-white">
                  {session.current_question.question}
                </p>
                {session.current_question.evidence_source && (
                  <p className="text-xs text-slate-500 mt-2">
                    Resume evidence: {session.current_question.evidence_source}
                  </p>
                )}
              </div>

              {/* Microphone Capture Controls */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleStartListening}
                      className={`px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                        listening
                          ? 'bg-red-600 hover:bg-red-700 text-white'
                          : 'bg-brand-600 hover:bg-brand-700 text-white'
                      }`}
                    >
                      {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      {listening ? 'Stop Microphone' : 'Answer with Microphone'}
                    </button>

                    {listening && (
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
                        <div className="w-24 h-2 rounded-full bg-slate-200 dark:bg-navy-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-100"
                            style={{ width: `${Math.max(10, micLevel)}%` }}
                          />
                        </div>
                        <span className="text-xs text-slate-500">Listening...</span>
                      </div>
                    )}
                  </div>

                  <select
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    aria-label="Select Female Voice"
                    className="input-field text-xs w-auto max-w-[220px]"
                  >
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.name}>
                        Voice: {v.name}
                      </option>
                    ))}
                  </select>
                </div>

                {voiceError && (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                    {voiceError}
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-500 block mb-1.5">
                    Live Speech Transcript (you can review or refine before submitting)
                  </label>
                  <textarea
                    rows={4}
                    value={interimText ? `${answerDraft} ${interimText}`.trim() : answerDraft}
                    onChange={(e) => setAnswerDraft(e.target.value)}
                    placeholder="Click 'Answer with Microphone' and speak naturally in English, or type/edit your answer here..."
                    className="input-field text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={submittingAnswer}
                    onClick={() => handleSubmitAnswer(true)}
                    className="btn-secondary text-sm inline-flex items-center gap-1.5"
                  >
                    <SkipForward className="h-4 w-4" /> Skip Question
                  </button>
                  <button
                    type="button"
                    disabled={submittingAnswer}
                    onClick={() => handleSubmitAnswer(false)}
                    className="btn-primary text-sm inline-flex items-center gap-2"
                  >
                    <Send className="h-4 w-4" />
                    {submittingAnswer ? 'Analyzing Answer...' : 'Submit & Next Question'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Completion Summary */}
        {session.status === 'completed' && (
          <div className="card p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 shrink-0" />
              <div>
                <h2 className="text-xl font-bold">Interview Completed</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  Thank you, {session.candidate_name}. Your transcript and rubric-based performance report have been saved securely for the hiring team.
                </p>
              </div>
            </div>

            {session.report_summary && (
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Interview Performance Summary</span>
                  <span className="text-lg font-bold text-brand-600">
                    {session.report_summary.overall_score}%
                  </span>
                </div>
                {session.report_summary.strengths?.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">Observed Strengths</h4>
                    <ul className="list-disc pl-5 text-sm space-y-1">
                      {session.report_summary.strengths.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {session.report_summary.suggested_learning_topics?.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold uppercase text-slate-500 mb-1">Suggested Learning Topics</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {session.report_summary.suggested_learning_topics.map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-0.5 rounded-full text-xs bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-xs text-slate-500">{session.report_summary.hr_recommendation_note}</p>
              </div>
            )}
          </div>
        )}

        {/* Saved Q&A Transcript Log */}
        {session.transcript && session.transcript.length > 0 && (
          <div className="card p-6 space-y-3">
            <h3 className="text-sm font-bold">Recorded Interview Transcript</h3>
            <div className="space-y-3">
              {session.transcript.map((item, idx) => (
                <div
                  key={`${item.question_id}-${idx}`}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-sm space-y-1"
                >
                  <p className="font-semibold text-xs text-brand-600">
                    Q{idx + 1} ({item.category}): {item.question}
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    {item.skipped ? <em>Skipped by candidate</em> : item.answer}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
