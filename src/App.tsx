import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Database, LogOut } from 'lucide-react';
import { AuditoriumModule } from './components/AuditoriumModule';
import { BrandCrest } from './components/BrandCrest';
import { CheckInView } from './components/CheckInView';
import { CounselingModule } from './components/CounselingModule';
import { HoldToConfirmButton } from './components/HoldToConfirmButton';
import { LibrarySportsModule } from './components/LibrarySportsModule';
import { LoginView } from './components/LoginView';
import { MyBookingsView } from './components/MyBookingsView';
import { NoticeBanner } from './components/NoticeBanner';
import { useElasticPill } from './hooks/useElasticPill';
import {
  getUserProfile,
  resetAllBookings,
  seedDemoData,
  signInStaffOrCounselor,
  signInStudentByIdAndName,
  signOutAccount,
  subscribeFacilities,
} from './firebase/bookingService';
import { auth, isFirebaseConfigured } from './firebase/config.js';
import type { AppView, BookingRecord, FacilityRecord, UserProfile, UserRole } from './types';

function getDefaultViewForRole(role: UserRole): AppView {
  if (role === 'STAFF') return 'check-in';
  if (role === 'COUNSELOR') return 'counseling';
  return 'auditorium';
}

function getAllowedViewsForRole(role: UserRole): Array<{ id: AppView; label: string }> {
  if (role === 'STUDENT') {
    return [
      { id: 'auditorium', label: 'Auditorium' },
      { id: 'library-sports', label: 'Courts & Study' },
      { id: 'counseling', label: 'Counseling' },
      { id: 'my-bookings', label: 'My Bookings' },
    ];
  }
  if (role === 'STAFF') {
    return [
      { id: 'check-in', label: 'Check-In' },
      { id: 'auditorium', label: 'Auditorium' },
      { id: 'library-sports', label: 'Courts & Study' },
      { id: 'my-bookings', label: 'My Bookings' },
    ];
  }
  return [
    { id: 'counseling', label: 'Counseling Queue' },
    { id: 'check-in', label: 'Check-In' },
  ];
}

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function App() {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<AppView>('auditorium');
  const [viewSlideDir, setViewSlideDir] = useState<'left' | 'right' | null>(null);
  const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [seedBusy, setSeedBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);
  const [pendingAuditoriumHold, setPendingAuditoriumHold] = useState<BookingRecord | null>(null);
  const navContainerRef = useRef<HTMLElement | null>(null);
  const navBtnRefs = useRef<Record<string, HTMLElement | null>>({});
  const navPillRef = useRef<HTMLSpanElement | null>(null);
  const mobileNavContainerRef = useRef<HTMLElement | null>(null);
  const mobileNavBtnRefs = useRef<Record<string, HTMLElement | null>>({});
  const mobileNavPillRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setFacilities([]);
        setAuthReady(true);
        return;
      }

      try {
        const profile = await getUserProfile(fbUser.uid);
        if (profile) {
          setUser(profile);
          setActiveView((current) => {
            const allowed = getAllowedViewsForRole(profile.role).map((item) => item.id);
            return allowed.includes(current) ? current : getDefaultViewForRole(profile.role);
          });
        }
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : 'Could not load user profile.');
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !user) {
      setFacilities([]);
      return;
    }

    const unsubscribe = subscribeFacilities(
      (items) => setFacilities(items),
      (err) => setGlobalError(err.message)
    );
    return unsubscribe;
  }, [user]);

  const handleSeedDemoData = useCallback(async () => {
    setSeedBusy(true);
    setGlobalError(null);
    setGlobalNotice(null);
    try {
      const result = await seedDemoData();
      setGlobalNotice(
        `Seeded ${result.facilitiesWritten} facilities and ${result.studentsWritten} authorized students (26CR010101–26CR010110).`
      );
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not seed demo data.');
    } finally {
      setSeedBusy(false);
    }
  }, []);

  const handleResetAllBookings = useCallback(async () => {
    if (!user || user.role !== 'STAFF') return;
    setResetBusy(true);
    setGlobalError(null);
    setGlobalNotice(null);
    try {
      const result = await resetAllBookings({ requesterRole: user.role });
      setPendingAuditoriumHold(null);
      setGlobalNotice(
        `Reset complete: cleared ${result.bookingsDeleted} booking${result.bookingsDeleted === 1 ? '' : 's'} and ${result.slotLocksDeleted} slot lock${result.slotLocksDeleted === 1 ? '' : 's'}. Students, users, and facilities were left untouched.`
      );
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not reset bookings.');
    } finally {
      setResetBusy(false);
    }
  }, [user]);

  const navigateToView = useCallback(
    (nextView: AppView) => {
      if (!user || nextView === activeView) return;
      const items = getAllowedViewsForRole(user.role);
      const prevIdx = items.findIndex((item) => item.id === activeView);
      const nextIdx = items.findIndex((item) => item.id === nextView);
      if (prevIdx >= 0 && nextIdx >= 0) {
        setViewSlideDir(nextIdx > prevIdx ? 'right' : 'left');
      } else {
        setViewSlideDir(null);
      }
      setActiveView(nextView);
    },
    [user, activeView]
  );

  useElasticPill({
    activeKey: user ? activeView : '',
    containerRef: navContainerRef,
    itemRefs: navBtnRefs,
    pillRef: navPillRef,
  });

  useElasticPill({
    activeKey: user ? activeView : '',
    containerRef: mobileNavContainerRef,
    itemRefs: mobileNavBtnRefs,
    pillRef: mobileNavPillRef,
  });

  const handleStudentLogin = async (params: { name: string; studentId: string }) => {
    setAuthBusy(true);
    setGlobalError(null);
    setGlobalNotice(null);
    try {
      const profile = await signInStudentByIdAndName(params);
      setUser(profile);
      setActiveView(getDefaultViewForRole(profile.role));
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Student verification failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStaffLogin = async (params: { staffId: string; password: string }) => {
    setAuthBusy(true);
    setGlobalError(null);
    setGlobalNotice(null);
    try {
      const profile = await signInStaffOrCounselor(params);
      setUser(profile);
      setActiveView(getDefaultViewForRole(profile.role));
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Staff sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setUser(null);
    setFacilities([]);
    setPendingAuditoriumHold(null);
    setGlobalError(null);
    setGlobalNotice(null);
  };

  if (!authReady) {
    return (
      <div className="bg-dot-grid flex min-h-screen items-center justify-center text-sm font-medium text-slate-500">
        Loading Campus Reserve...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        firebaseConfigured={isFirebaseConfigured}
        authBusy={authBusy}
        error={globalError}
        notice={globalNotice}
        onDismissError={() => setGlobalError(null)}
        onDismissNotice={() => setGlobalNotice(null)}
        onStudentLogin={handleStudentLogin}
        onStaffLogin={handleStaffLogin}
      />
    );
  }

  const navItems = getAllowedViewsForRole(user.role);
  const isStaff = user.role === 'STAFF';
  const isCounselor = user.role === 'COUNSELOR';
  const isStudent = user.role === 'STUDENT';
  const initials = getUserInitials(user.name);

  return (
    <div className="bg-dot-grid min-h-screen text-[#0F172A]">
      <header className="sticky top-0 z-50 border-b border-slate-200/60 bg-white/70 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6 lg:gap-8">
          <button
            type="button"
            onClick={() => navigateToView(getDefaultViewForRole(user.role))}
            className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left transition-opacity hover:opacity-85"
          >
            <BrandCrest />
            <span className="text-[15px] font-semibold tracking-tight text-[#0B1329] sm:text-base">
              Campus Reserve
            </span>
          </button>

          <nav
            ref={navContainerRef}
            aria-label="Workspace navigation"
            className="relative hidden items-center rounded-full border border-slate-200/60 bg-slate-100/70 p-1 lg:flex"
          >
            <span
              ref={navPillRef}
              aria-hidden="true"
              className="pointer-events-none absolute z-0 rounded-full bg-indigo-50 opacity-0 ring-1 ring-inset ring-indigo-200/70 will-change-[left,right,transform]"
            />
            {navItems.map((item) => (
              <button
                key={item.id}
                ref={(node) => {
                  navBtnRefs.current[item.id] = node;
                }}
                type="button"
                onClick={() => navigateToView(item.id)}
                className={`relative z-10 shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-200 ${
                  activeView === item.id
                    ? 'text-indigo-700'
                    : 'text-[#1E293B]/75 hover:text-[#0B1329]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 py-1 pr-3 pl-1 text-xs shadow-2xs sm:inline-flex">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B1329] text-[10px] font-semibold tracking-tight text-white"
              >
                {initials}
              </span>
              <span className="max-w-[140px] truncate font-medium text-[#0B1329]">{user.name}</span>
              {user.studentId ? (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {user.studentId}
                  </span>
                </>
              ) : !isStudent ? (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[11px] text-indigo-700">{user.role}</span>
                </>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200/80 bg-white px-3.5 py-1.5 text-xs font-medium text-[#1E293B] shadow-2xs transition-all duration-200 hover:border-slate-300 hover:bg-slate-50 hover:text-[#0B1329]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>

        <nav
          ref={mobileNavContainerRef}
          aria-label="Mobile navigation"
          className="relative flex gap-1.5 overflow-x-auto border-t border-slate-200/60 bg-white/60 px-6 py-2 lg:hidden"
        >
          <span
            ref={mobileNavPillRef}
            aria-hidden="true"
            className="pointer-events-none absolute z-0 rounded-full bg-indigo-50 opacity-0 ring-1 ring-inset ring-indigo-200/70 will-change-[left,right,transform]"
          />
          {navItems.map((item) => (
            <button
              key={item.id}
              ref={(node) => {
                mobileNavBtnRefs.current[item.id] = node;
              }}
              type="button"
              onClick={() => navigateToView(item.id)}
              className={`relative z-10 shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-200 ${
                activeView === item.id
                  ? 'text-indigo-700'
                  : 'text-slate-600 hover:text-[#0B1329]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {(isStaff || isCounselor) && (
        <div className="border-b border-slate-200/60 bg-white/60 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-2.5 text-xs">
            <p className="text-slate-500">
              Signed in as <span className="font-medium text-[#0B1329]">{user.name}</span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-slate-700">{user.role}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {isStaff && (
                <HoldToConfirmButton
                  label="Reset All Bookings"
                  holdingLabel="Hold to reset..."
                  busyLabel="Resetting..."
                  busy={resetBusy}
                  onConfirm={handleResetAllBookings}
                />
              )}
              <button
                type="button"
                onClick={handleSeedDemoData}
                disabled={seedBusy}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B] shadow-2xs transition-all hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                {seedBusy ? 'Seeding...' : 'Seed Demo Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-6 py-8 sm:py-10">
        {(globalError || globalNotice) && (
          <div className="mb-6 space-y-3">
            {globalError && (
              <NoticeBanner
                tone="error"
                message={globalError}
                onDismiss={() => setGlobalError(null)}
              />
            )}
            {globalNotice && (
              <NoticeBanner
                tone="success"
                message={globalNotice}
                onDismiss={() => setGlobalNotice(null)}
              />
            )}
          </div>
        )}

        <div
          key={activeView}
          className={
            viewSlideDir === 'right'
              ? 'anim-slide-from-right'
              : viewSlideDir === 'left'
                ? 'anim-slide-from-left'
                : 'anim-fade-in'
          }
        >
          {activeView === 'auditorium' && !isCounselor && (
            <AuditoriumModule
              user={user}
              facilities={facilities}
              activeHoldFromParent={pendingAuditoriumHold}
              onClearParentHold={() => setPendingAuditoriumHold(null)}
              onSeedPrompt={handleSeedDemoData}
            />
          )}

          {activeView === 'library-sports' && !isCounselor && (
            <LibrarySportsModule
              user={user}
              facilities={facilities}
              onSeedPrompt={handleSeedDemoData}
            />
          )}

          {activeView === 'counseling' && !isStaff && (
            <CounselingModule user={user} facilities={facilities} />
          )}

          {activeView === 'my-bookings' && !isCounselor && (
            <MyBookingsView
              user={user}
              onResumeAuditoriumHold={(hold) => {
                setPendingAuditoriumHold(hold);
                navigateToView('auditorium');
              }}
            />
          )}

          {activeView === 'check-in' && !isStudent && <CheckInView user={user} />}
        </div>
      </main>
    </div>
  );
}
