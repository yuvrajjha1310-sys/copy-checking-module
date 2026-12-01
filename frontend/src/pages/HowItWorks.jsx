import { PageHeader } from '../components/ui';

const FLOW = [
  ['Student uploads', 'Typed file or photo of handwriting'],
  ['AI reads it', 'Handwriting is turned into text'],
  ['Marks by checklist', 'Each question is checked against the key'],
  ['Copy check', 'Compared with every other student'],
  ['Teacher reviews', 'Only flagged work needs a look'],
  ['Results', 'Release marks and download the report'],
];

const SCRIPT = [
  'Home: "Four steps: class, assignment, copies, review."',
  'Class setup: import students from a CSV.',
  'Assignments: show the questions, the checklist and the saved keys.',
  'Check: upload copies in bulk and watch them get marked.',
  'Open a flagged copy and press Compare copies to show the matching passages.',
  'Results: release the marks, then download the class report.',
  'Log in as a student to show the feedback and the re-check request.',
];

const LIMITS = [
  ['Handwriting is read by AI', 'Accuracy changes with the writing, the photo and the light. Messy or faint pages can be misread, so the teacher can open the text and correct it.'],
  ['Marks are a suggestion', 'The AI can be wrong. Work it is unsure about goes to the teacher, and the teacher can change any mark before students see it.'],
  ['Copy check finds matching wording', 'It looks for long runs of identical words between students. A high match is a reason to look, not proof of copying. The teacher decides.'],
  ['Free services have limits', 'The AI service and the free hosting have daily limits and can be slow after a quiet period. Very large uploads may need to be done in smaller batches.'],
  ['Passwords are reset by a person', 'There is no email service. "Forgot password" tells the teacher, who gives a temporary password that must be changed at the next sign in.'],
  ['Face sign in is optional', 'Only numbers describing a face are stored, never a photo. It can fail in poor light, so the password always works.'],
];

export default function HowItWorks() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-6 animate-page-in">
      <PageHeader eyebrow="Guide" title="How it works" subtitle="The whole system on one page." />
      <div className="grid sm:grid-cols-3 gap-3 mb-8">
        {FLOW.map(([t, d], i) => (
          <div key={t} className="card-surface rounded-xl p-4">
            <p className="text-xs font-mono text-[var(--accent)]">STEP {i + 1}</p>
            <p className="font-medium text-[var(--ink)] mt-1">{t}</p>
            <p className="text-xs text-[var(--muted)] mt-1">{d}</p>
          </div>
        ))}
      </div>
      <div className="card-surface rounded-xl p-5">
        <h2 className="font-display text-lg text-[var(--ink)] mb-3">Demo script (about 5 minutes)</h2>
        <ol className="list-decimal pl-5 space-y-1.5 text-sm text-[var(--ink)]">
          {SCRIPT.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="text-xs text-[var(--muted)] mt-4">
          Tip: press Load demo data on the Home page first. Demo students sign in with demo.student1@demo.local to demo.student4@demo.local and the password Demo@1234.
        </p>
      </div>
      <div className="card-surface rounded-xl p-5 mt-6">
        <h2 className="font-display text-lg text-[var(--ink)] mb-1">What it cannot do (stated honestly)</h2>
        <p className="text-xs text-[var(--muted)] mb-3">Knowing the limits is part of using the system well.</p>
        <ul className="space-y-3">
          {LIMITS.map(([t, d]) => (
            <li key={t}>
              <p className="text-sm font-medium text-[var(--ink)]">{t}</p>
              <p className="text-xs text-[var(--muted)] mt-0.5">{d}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}