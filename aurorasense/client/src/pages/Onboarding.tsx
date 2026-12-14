import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { useAuth } from '../store';

/**
 * Question ordering mirrors the server's trait extraction:
 * indices 0,3,6,9 → visual · 1,4,7,10 → auditory · 2,5,8,11 → kinesthetic
 * 12 → tonal scale · 13 → spatial density · 14 → contrast.
 * Options are ordered low → high intensity for that trait.
 */
const QUESTIONS: { q: string; options: string[] }[] = [
  { q: 'When you remember a place, what comes back first?', options: ['A vague impression', 'The layout', 'Specific objects and where they sat', 'Exact colors and light'] },
  { q: 'Background music while you work?', options: ['Never, I want silence', 'Rarely', 'Usually', 'Always, sound helps me think'] },
  { q: 'Learning a new device, you…', options: ['Read the manual first', 'Watch someone use it', 'Poke a few buttons', 'Take it apart in your hands'] },
  { q: 'A chart is most useful to you when it is…', options: ['A plain table', 'A single line', 'Multi-series with color', 'Fully visual: heatmaps, gradients, motion'] },
  { q: 'Do you notice when a room’s hum or fan pitch changes?', options: ['Never', 'Rarely', 'Often', 'Instantly, it breaks my focus'] },
  { q: 'In a museum you most want to…', options: ['Read every placard', 'Stand back and look', 'Walk the space in a loop', 'Touch everything (if allowed)'] },
  { q: 'Your ideal desktop wallpaper is…', options: ['Solid dark', 'Subtle texture', 'A landscape photo', 'Vivid generative art'] },
  { q: 'Can you replay a song accurately in your head?', options: ['Not really', 'The chorus', 'Most of it', 'Note for note, with instruments'] },
  { q: 'When explaining a route, you…', options: ['List street names', 'Describe landmarks', 'Sketch it in the air', 'Physically walk them through it'] },
  { q: 'How much visual detail before a scene feels “busy”?', options: ['Very little, keep it sparse', 'Some', 'Quite a lot', 'Bring everything, I filter well'] },
  { q: 'Numbers read aloud vs. shown on screen?', options: ['On screen only', 'Mostly on screen', 'Either works', 'Aloud, I hold sound better'] },
  { q: 'Long meetings: what keeps you engaged?', options: ['Notes and documents', 'Slides', 'Standing or pacing', 'Sketching or fidgeting constantly'] },
  { q: 'Which sound-world fits you best?', options: ['Calm and open (pentatonic)', 'Bright and resolved (major)', 'Moody and deep (minor)', 'Curious, slightly unresolved (dorian)'] },
  { q: 'How close together should things sit in your world?', options: ['Wide open space', 'Roomy', 'Comfortably close', 'Dense, I like a crowded sky'] },
  { q: 'Contrast preference?', options: ['Soft and low-contrast', 'Gentle', 'Punchy', 'Maximum contrast'] },
];

/** Number of quiz questions; the README and the server's trait extraction both assume it. */
export const QUIZ_QUESTION_COUNT = QUESTIONS.length;

/** Keeps the saved answers that still fit the questions, in order, stopping at the first one that does not. */
export function savedAnswers(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out: number[] = [];
  for (let i = 0; i < Math.min(value.length, QUESTIONS.length); i++) {
    const a = value[i];
    if (!Number.isInteger(a) || a < 0 || a >= QUESTIONS[i].options.length) break;
    out.push(a);
  }
  return out;
}

export default function Onboarding() {
  const [answers, setAnswers] = useState<number[]>([]);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setProfileDone = useAuth((s) => s.setProfileDone);
  const hasProfile = useAuth((s) => s.hasProfile);
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  const refocusAfterFailedSave = useRef(false);

  // Retuning: show the answers saved last time as chosen, so each one can be kept or changed.
  useEffect(() => {
    if (!hasProfile) return;
    let cancelled = false;
    api
      .get('/profile')
      .then((res: { profile?: { answers?: unknown } | null }) => {
        const saved = savedAnswers(res?.profile?.answers);
        if (!cancelled && saved.length) setAnswers((prev) => (prev.length ? prev : saved));
      })
      .catch(() => {
        // Without the earlier answers the quiz still works; it just starts blank.
      });
    return () => {
      cancelled = true;
    };
  }, [hasProfile]);

  // The answer buttons are replaced on every step, so move focus to the new question
  // instead of letting it fall back to the page.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  // The answers are disabled while the profile saves, which drops keyboard focus to the page.
  // When the save fails, put focus back on the answer that was chosen so it can be tried again.
  useEffect(() => {
    if (busy || !refocusAfterFailedSave.current) return;
    refocusAfterFailedSave.current = false;
    optionsRef.current?.querySelectorAll<HTMLButtonElement>('button')[answers[step] ?? 0]?.focus();
  }, [busy, answers, step]);

  const current = QUESTIONS[step];
  const progress = Math.round((step / QUESTIONS.length) * 100);

  /** Up and Down arrows (also Left and Right, Home and End) move between the answers of the current question. */
  function onOptionsKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(optionsRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at === -1 || buttons.length === 0) return;
    let to: number;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        to = (at + 1) % buttons.length;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        to = (at - 1 + buttons.length) % buttons.length;
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = buttons.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    buttons[to].focus();
  }

  async function choose(optionIndex: number) {
    const next = [...answers];
    next[step] = optionIndex;
    setAnswers(next);
    if (step < QUESTIONS.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.put('/profile', { answers: next });
      setProfileDone();
      navigate('/studio', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your profile.');
      refocusAfterFailedSave.current = true;
      setBusy(false);
    }
  }

  return (
    <main id="main" className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-xl">
        <p id="quiz-step" className="mb-2 text-xs uppercase tracking-[0.3em] text-dim">
          <span aria-hidden="true">cognitive profile · </span>Question {step + 1} of {QUESTIONS.length}
        </p>
        <div
          role="progressbar"
          aria-label="Profile progress"
          aria-valuemin={1}
          aria-valuemax={QUESTIONS.length}
          aria-valuenow={step + 1}
          aria-valuetext={`Question ${step + 1} of ${QUESTIONS.length}`}
          className="mb-8 h-1 overflow-hidden rounded-full bg-line"
        >
          <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, background: 'linear-gradient(90deg,#4fe3c1,#9d8cff)' }} />
        </div>
        <h1 id="quiz-question" ref={headingRef} tabIndex={-1} aria-describedby="quiz-step quiz-keys" className="font-display text-2xl font-light leading-snug outline-none">{current.q}</h1>
        <p id="quiz-keys" className="sr-only">Use the arrow keys to move between answers, then press Enter to choose.</p>
        <div
          ref={optionsRef}
          role="group"
          aria-labelledby="quiz-question"
          onKeyDown={onOptionsKeyDown}
          className="mt-8 space-y-3"
        >
          {current.options.map((opt, i) => (
            <button
              key={opt}
              type="button"
              disabled={busy}
              onClick={() => choose(i)}
              aria-pressed={answers[step] === i}
              className={`card block w-full px-5 py-4 text-left text-sm transition-colors hover:border-aurora/60 ${answers[step] === i ? 'border-aurora/60' : ''}`}
            >
              {opt}
            </button>
          ))}
        </div>
        <div className="mt-6 flex items-center justify-between text-sm text-dim">
          <button type="button" className="disabled:opacity-30" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>
            <span aria-hidden="true">← </span>Back
          </button>
          <button type="button" onClick={() => navigate('/studio')} className="hover:text-ink">
            {hasProfile ? 'Back to studio' : 'Skip for now'}
          </button>
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-magenta">{error}</p>}
        <p className="mt-8 text-xs leading-relaxed text-dim">
          These answers tune your palette width, motion, density, and musical scale. Every world you generate is
          rendered in your personal synesthetic language. Retake the quiz any time from the studio.
        </p>
      </div>
    </main>
  );
}
