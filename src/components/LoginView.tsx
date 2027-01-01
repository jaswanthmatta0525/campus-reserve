import { useRef, useState } from 'react';
import { ArrowRight, ShieldCheck, UserCheck } from 'lucide-react';
import campusHeroImage from '../assets/images/campus_architecture_hero_1798809417431.jpg';
import { BrandCrest } from './BrandCrest';
import { NoticeBanner } from './NoticeBanner';
import { UnderlineInput } from './UnderlineField';
import { useElasticPill } from '../hooks/useElasticPill';

interface LoginViewProps {
  firebaseConfigured: boolean;
  authBusy: boolean;
  error: string | null;
  notice: string | null;
  onDismissError: () => void;
  onDismissNotice: () => void;
  onStudentLogin: (params: { name: string; studentId: string }) => void;
  onStaffLogin: (params: { staffId: string; password: string }) => void;
}

const MAX_MAGNETIC_OFFSET = 4;

export function LoginView({
  firebaseConfigured,
  authBusy,
  error,
  notice,
  onDismissError,
  onDismissNotice,
  onStudentLogin,
  onStaffLogin,
}: LoginViewProps) {
  const [activeTab, setActiveTab] = useState<'student' | 'staff'>('student');
  const [slideDir, setSlideDir] = useState<'left' | 'right' | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const ctaRef = useRef<HTMLButtonElement | null>(null);
  const loginTabContainerRef = useRef<HTMLDivElement | null>(null);
  const loginTabRefs = useRef<Record<string, HTMLElement | null>>({});
  const loginTabPillRef = useRef<HTMLSpanElement | null>(null);

  useElasticPill({
    activeKey: activeTab,
    containerRef: loginTabContainerRef,
    itemRefs: loginTabRefs,
    pillRef: loginTabPillRef,
  });

  const handleMagneticMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const btn = ctaRef.current;
    if (!btn || authBusy || event.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = btn.getBoundingClientRect();
    const relX = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const relY = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const x = Math.max(-MAX_MAGNETIC_OFFSET, Math.min(MAX_MAGNETIC_OFFSET, relX * MAX_MAGNETIC_OFFSET));
    const y = Math.max(-MAX_MAGNETIC_OFFSET, Math.min(MAX_MAGNETIC_OFFSET, relY * MAX_MAGNETIC_OFFSET));
    btn.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  };

  const handleMagneticLeave = () => {
    const btn = ctaRef.current;
    if (!btn) return;
    btn.style.transform = 'translate3d(0, 0, 0)';
  };

  const switchTab = (next: 'student' | 'staff') => {
    if (next === activeTab) return;
    setSlideDir(next === 'staff' ? 'right' : 'left');
    setActiveTab(next);
    onDismissError();
  };

  const handleStudentSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onStudentLogin({ name: studentName, studentId });
  };

  const handleStaffSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onStaffLogin({ staffId, password: staffPassword });
  };

  return (
    <div className="bg-dot-grid min-h-screen text-[#0F172A]">
      <header className="sticky top-0 z-50 border-b border-slate-200/60 bg-white/70 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a href="#top" className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <BrandCrest />
            <span className="text-base font-semibold tracking-tight text-[#0B1329]">
              Campus Reserve
            </span>
          </a>
          <span className="whitespace-nowrap text-xs font-medium text-slate-500">
            Facility Booking Portal
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8 lg:py-12">
        <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
          <section className="flex flex-col justify-start lg:col-span-6">
            <div>
              <p className="text-xs font-medium text-slate-500">
                University Facilities · Verified Access
              </p>
              <h1
                className="mt-2.5 text-3xl font-semibold leading-tight tracking-tight text-[#0B1329] sm:text-[2.4rem]"
                style={{ textWrap: 'balance' }}
              >
                One clear desk for campus spaces and check-in.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                Reserve adjustable-duration auditorium holds, book ID-verified sports courts and
                study rooms, submit confidential counseling requests, and complete desk check-ins
                with Crockford Base32 passes.
              </p>

              <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200/60 bg-slate-100 shadow-sm transition-shadow duration-300 hover:shadow-md">
                {imageFailed ? (
                  <div className="flex aspect-[16/10] w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-8 text-center">
                    <p className="text-sm font-medium text-[#1E293B]">Main Campus Pavilion</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Auditorium · Courts · Study Rooms · Counseling
                    </p>
                  </div>
                ) : (
                  <img
                    src={campusHeroImage}
                    alt="Contemporary university campus courtyard and glass auditorium pavilion in daylight"
                    referrerPolicy="no-referrer"
                    onError={() => setImageFailed(true)}
                    className="aspect-[16/10] w-full object-cover"
                  />
                )}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-200/80 pt-5 text-sm">
              <div>
                <p className="font-mono text-base font-semibold text-[#0B1329] tabular-nums">
                  1–8 hrs
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Auditorium durations</p>
              </div>
              <div>
                <p className="font-mono text-base font-semibold text-[#0B1329] tabular-nums">
                  5 min
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Payment hold timer</p>
              </div>
              <div>
                <p className="font-mono text-base font-semibold text-[#0B1329] tabular-nums">
                  Strict
                </p>
                <p className="mt-0.5 text-xs text-slate-500">Role-isolated access</p>
              </div>
            </div>
          </section>

          <section className="flex flex-col justify-center lg:col-span-6">
            <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm ring-1 ring-inset ring-slate-900/[0.02] transition-shadow duration-300 hover:shadow-md sm:p-8">
              <div className="border-b border-slate-200/70 pb-4">
                <h2 className="text-lg font-semibold tracking-tight text-[#0B1329]">
                  Sign in to Campus Reserve
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Access is separated by student and staff credentials.
                </p>
              </div>

              <div className="mt-4 space-y-2.5">
                {!firebaseConfigured && (
                  <NoticeBanner
                    tone="warning"
                    title="Firebase configuration required"
                    message="Paste your real Firebase project credentials into src/firebase/config.js before signing in."
                  />
                )}
                {error && (
                  <NoticeBanner tone="error" message={error} onDismiss={onDismissError} />
                )}
                {notice && (
                  <NoticeBanner tone="success" message={notice} onDismiss={onDismissNotice} />
                )}
              </div>

              <div
                ref={loginTabContainerRef}
                className="relative mt-5 grid grid-cols-2 rounded-full border border-slate-200/60 bg-slate-100/80 p-1"
                role="tablist"
                aria-label="Login portal"
              >
                <span
                  ref={loginTabPillRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute z-0 rounded-full bg-indigo-50 opacity-0 ring-1 ring-inset ring-indigo-200/70 will-change-[left,right,transform]"
                />
                <button
                  ref={(node) => {
                    loginTabRefs.current.student = node;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'student'}
                  onClick={() => switchTab('student')}
                  className={`relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-colors duration-200 ${
                    activeTab === 'student'
                      ? 'text-indigo-700'
                      : 'text-[#1E293B]/75 hover:text-[#0B1329]'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Student / Club Login
                </button>
                <button
                  ref={(node) => {
                    loginTabRefs.current.staff = node;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'staff'}
                  onClick={() => switchTab('staff')}
                  className={`relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-colors duration-200 ${
                    activeTab === 'staff'
                      ? 'text-indigo-700'
                      : 'text-[#1E293B]/75 hover:text-[#0B1329]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Staff / Counselor Login
                </button>
              </div>

              <div className="overflow-hidden">
                <div
                  key={activeTab}
                  className={
                    slideDir === 'right'
                      ? 'anim-slide-from-right'
                      : slideDir === 'left'
                        ? 'anim-slide-from-left'
                        : ''
                  }
                >
                  {activeTab === 'student' ? (
                    <form onSubmit={handleStudentSubmit} className="mt-6 space-y-6">
                      <UnderlineInput
                        id="student-login-name"
                        label="Full name"
                        type="text"
                        required
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder="Enter your full name"
                        helperText="Must match the name registered under your Student ID."
                      />

                      <UnderlineInput
                        id="student-login-id"
                        label="Student ID"
                        type="text"
                        required
                        mono
                        maxLength={10}
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value.toUpperCase())}
                        placeholder="Enter your Student ID"
                        className="uppercase placeholder:normal-case"
                      />

                      <button
                        ref={ctaRef}
                        type="submit"
                        disabled={authBusy}
                        onPointerMove={handleMagneticMove}
                        onPointerLeave={handleMagneticLeave}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3 text-sm font-medium text-white shadow-md shadow-indigo-600/20 transition-[transform,box-shadow,filter] duration-200 ease-out hover:from-indigo-700 hover:to-violet-700 hover:shadow-lg hover:shadow-indigo-600/30 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {authBusy ? 'Verifying student record...' : 'Verify & Sign In'}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleStaffSubmit} className="mt-6 space-y-6">
                      <UnderlineInput
                        id="staff-login-id"
                        label="Staff or Counselor ID"
                        type="text"
                        required
                        mono
                        maxLength={10}
                        value={staffId}
                        onChange={(e) => setStaffId(e.target.value.toUpperCase())}
                        placeholder="Enter your Staff or Counselor ID"
                        className="uppercase placeholder:normal-case"
                      />

                      <UnderlineInput
                        id="staff-login-password"
                        label="Password"
                        type="password"
                        required
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Enter your password"
                      />

                      <button
                        ref={ctaRef}
                        type="submit"
                        disabled={authBusy}
                        onPointerMove={handleMagneticMove}
                        onPointerLeave={handleMagneticLeave}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3 text-sm font-medium text-white shadow-md shadow-indigo-600/20 transition-[transform,box-shadow,filter] duration-200 ease-out hover:from-indigo-700 hover:to-violet-700 hover:shadow-lg hover:shadow-indigo-600/30 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {authBusy ? 'Signing in...' : 'Sign In to Desk'}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
