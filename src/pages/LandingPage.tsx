import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { UiIcon, type UiIconName } from '../components/Icons';
import { GlassCard } from '../components/UiPrimitives';
import DoodleCrewFooter, { type CrewMember } from '../components/ui/doodle-crew-footer';
import PeopleCrewHero from '../components/ui/people-crew-hero';
import { submitWalkthroughInquiry, type SessionUser } from '../services/api';
import { playDropSound, playNoticeSound, playRejectSound, playSuccessSound } from '../utils/sound';

interface LandingPageProps {
  sound: boolean;
  sessionUser: SessionUser | null;
  onNotice: (msg: string) => void;
}

type PreviewTab = 'overview' | 'directory' | 'leave' | 'payroll' | 'travel';

const PREVIEW_TABS: Array<{ id: PreviewTab; label: string; icon: UiIconName }> = [
  { id: 'overview', label: 'Overview', icon: 'pulse' },
  { id: 'directory', label: 'Directory', icon: 'users' },
  { id: 'leave', label: 'Leave', icon: 'clock' },
  { id: 'payroll', label: 'Payroll', icon: 'currency' },
  { id: 'travel', label: 'Travel', icon: 'send' },
];

const BOLEK_CREW: CrewMember[] = [
  {
    kind: 'yeti',
    letter: 0,
    seat: 'front',
    offset: -0.3,
    name: 'Bruno',
    says: 'Directory & attendance synced.',
  },
  {
    kind: 'bird',
    letter: 1,
    seat: 'top',
    offset: 0.02,
    name: 'Pip',
    says: 'All leave balances updated.',
  },
  {
    kind: 'mushroom',
    letter: 2,
    seat: 'front',
    offset: 0.14,
    scale: 0.94,
    name: 'Morel',
    says: 'Payslips ready to download.',
  },
  {
    kind: 'kid',
    letter: 3,
    seat: 'top',
    offset: -0.02,
    name: 'Juno',
    says: 'Passkey sign-in verified.',
  },
  {
    kind: 'ghost',
    letter: 4,
    seat: 'behind',
    offset: -0.08,
    name: 'Boo',
    says: 'Travel itineraries reviewed.',
  },
  {
    kind: 'cat',
    letter: 4,
    seat: 'front',
    offset: 0.44,
    flip: true,
    name: 'Patch',
    says: 'Ready when your team is.',
  },
];

const ATTENDANCE_SAMPLE = [
  { day: 'Mon', pct: 95 },
  { day: 'Tue', pct: 97 },
  { day: 'Wed', pct: 94 },
  { day: 'Thu', pct: 98 },
  { day: 'Fri', pct: 92 },
];

export function LandingPage({ sound, sessionUser, onNotice }: LandingPageProps) {
  const navigate = useNavigate();
  const [previewTab, setPreviewTab] = useState<PreviewTab>('overview');

  // Walkthrough inquiry form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [teamSize, setTeamSize] = useState('25-100');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [inquiryResult, setInquiryResult] = useState<{
    id: string;
    emailSent: boolean;
  } | null>(null);

  function goPrimaryRoute() {
    playDropSound(sound);
    navigate(sessionUser ? '/dashboard' : '/login');
  }

  function scrollToSection(id: string) {
    playNoticeSound(sound);
    if (id === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleFooterLinkClick(href: string, event: React.MouseEvent<HTMLAnchorElement>) {
    if (href.startsWith('#')) {
      event.preventDefault();
      scrollToSection(href.slice(1));
      return;
    }
    if (href.startsWith('/')) {
      event.preventDefault();
      playDropSound(sound);
      if (!sessionUser && href !== '/login' && href !== '/' && href !== '/landing') {
        navigate('/login', { state: { from: href } });
        return;
      }
      navigate(href);
    }
  }

  async function handleInquirySubmit(ev: FormEvent) {
    ev.preventDefault();
    setFormError('');

    if (name.trim().length < 2) {
      playRejectSound(sound);
      setFormError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      playRejectSound(sound);
      setFormError('Please enter a valid work email address.');
      return;
    }
    if (company.trim().length < 2) {
      playRejectSound(sound);
      setFormError('Please enter your organization name.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitWalkthroughInquiry({
        name: name.trim(),
        email: email.trim(),
        company: company.trim(),
        teamSize,
        message: message.trim() || undefined,
      });
      playSuccessSound(sound);
      setInquiryResult({ id: result.id, emailSent: result.emailSent });
      onNotice('Walkthrough request submitted.');
      setName('');
      setEmail('');
      setCompany('');
      setMessage('');
    } catch (err) {
      playRejectSound(sound);
      setFormError(
        err instanceof Error ? err.message : 'Unable to submit request. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col text-[var(--ink)] bg-transparent">
      {/* 3-Zone Sticky Marketing Header */}
      <header
        data-safe-area-sticky-top={true}
        className="sticky z-30 glass-strong !rounded-none !border-x-0 !border-t-0"
        style={{ top: 'var(--safe-area-inset-top, 0px)' }}
      >
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 h-[64px] flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              playDropSound(sound);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 shrink-0"
          >
            <img
              src="/src/assets/images/bolek_hris_logo_gray_1795152689064.jpg"
              alt="Bolek HRIS"
              referrerPolicy="no-referrer"
              width={36}
              height={36}
              className="w-9 h-9 rounded-xl object-cover border border-slate-200 shadow-sm shrink-0"
            />
            <span className="font-display font-bold text-[17px] tracking-tight whitespace-nowrap text-[#374151]">
              Bolek HRIS
            </span>
          </a>

          <nav
            aria-label="Primary marketing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#6B7280]"
          >
            <a
              href="#capabilities"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('capabilities');
              }}
              className="whitespace-nowrap hover:text-[#374151] transition-colors"
            >
              Capabilities
            </a>
            <a
              href="#workflows"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('workflows');
              }}
              className="whitespace-nowrap hover:text-[#374151] transition-colors"
            >
              Workflows
            </a>
            <a
              href="#security"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('security');
              }}
              className="whitespace-nowrap hover:text-[#374151] transition-colors"
            >
              Security
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('contact');
              }}
              className="whitespace-nowrap hover:text-[#374151] transition-colors"
            >
              Request Demo
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {sessionUser ? (
              <button
                type="button"
                data-sound-handled="true"
                onClick={goPrimaryRoute}
                className="btn-primary !px-5 !text-xs whitespace-nowrap"
              >
                <UiIcon name="logIn" size={15} color="white" />
                Open Workspace
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={() => scrollToSection('contact')}
                  className="hidden sm:inline-flex btn-ghost !text-xs whitespace-nowrap"
                >
                  Request Demo
                </button>
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={goPrimaryRoute}
                  className="btn-primary !px-5 !text-xs whitespace-nowrap"
                >
                  <UiIcon name="logIn" size={15} color="white" />
                  Sign In
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero: Proposition + Hand-drawn People & HR Sketchbook Stage */}
        <section className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-10 sm:pt-14 pb-10 sm:pb-14 space-y-8 sm:space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 lg:gap-12 items-end">
            <div className="space-y-4 sm:space-y-5">
              <p className="text-xs font-semibold tracking-[0.1em] text-[#6B7280]">
                People Operations · Attendance · Leave · Payroll · Travel
              </p>

              <h1 className="font-display font-bold text-[clamp(2.2rem,4.3vw,3.65rem)] leading-[1.06] tracking-[-0.035em] text-[#374151] text-balance">
                One workspace for every people decision.
              </h1>

              <p className="text-[15px] sm:text-[17px] leading-[1.65] text-[#6B7280] max-w-[54ch]">
                Onboard employees, record daily attendance, approve time off and corporate travel,
                and issue itemized monthly payroll from one calm, structured system.
              </p>
            </div>

            <div className="space-y-5 lg:pb-1">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={goPrimaryRoute}
                  className="btn-primary !px-6 !text-sm whitespace-nowrap shrink-0"
                >
                  <UiIcon name="logIn" size={16} color="white" />
                  {sessionUser ? 'Open Workspace' : 'Sign In to Workspace'}
                </button>

                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={() => scrollToSection('capabilities')}
                  className="btn-ghost !px-5 !text-sm whitespace-nowrap shrink-0"
                >
                  Explore Capabilities
                </button>
              </div>

              <div className="pt-4 border-t border-[#E4E7EC] grid grid-cols-3 gap-4 text-xs text-[#6B7280]">
                <div>
                  <span className="font-display font-bold text-sm text-[#374151] block">
                    6 Core Modules
                  </span>
                  <span>Directory to payroll</span>
                </div>
                <div>
                  <span className="font-display font-bold text-sm text-[#374151] block">
                    Passwordless
                  </span>
                  <span>Passkeys, SSO &amp; OTP</span>
                </div>
                <div>
                  <span className="font-display font-bold text-sm text-[#374151] block">
                    Bulk CSV Ready
                  </span>
                  <span>Roster &amp; payslips</span>
                </div>
              </div>
            </div>
          </div>

          <PeopleCrewHero
            wordmark="PEOPLE"
            onMemberPoke={() => playNoticeSound(sound)}
            onDoodlePop={() => playDropSound(sound)}
          />
        </section>

        {/* Interactive Light Workspace Preview Band */}
        <section
          id="preview"
          className="mx-auto max-w-[1280px] px-4 sm:px-6 py-12 sm:py-16 border-t border-[#E4E7EC]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[0.82fr_1.18fr] gap-8 lg:gap-12 items-center">
            <div className="space-y-4">
              <p className="text-xs font-semibold tracking-[0.1em] text-[#6B7280]">
                Live Workspace Tour
              </p>
              <h2 className="font-display font-bold text-[clamp(1.65rem,2.8vw,2.25rem)] tracking-tight text-[#374151] leading-tight text-balance">
                Every HR module in a single calm surface.
              </h2>
              <p className="text-sm text-[#6B7280] leading-relaxed">
                Switch between directory rosters, daily attendance snapshots, live leave balances,
                itemized payroll runs, and travel approvals to see how data stays connected.
              </p>
            </div>

            <GlassCard className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECEFF3]">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/src/assets/images/bolek_hris_logo_gray_1795152689064.jpg"
                    alt=""
                    referrerPolicy="no-referrer"
                    width={28}
                    height={28}
                    className="w-7 h-7 rounded-lg object-cover border border-slate-200"
                  />
                  <div>
                    <p className="font-display font-bold text-sm text-[#374151]">
                      Bolek HRIS Workspace
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      Interactive module preview
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#5A6270] tabular">
                  Active Cycle
                </span>
              </div>

              {/* Module Switcher */}
              <div
                role="tablist"
                aria-label="Workspace module preview"
                className="flex flex-wrap gap-1.5 py-3.5 border-b border-[#ECEFF3]"
              >
                {PREVIEW_TABS.map((item) => {
                  const active = previewTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-sound-handled="true"
                      onClick={() => {
                        playNoticeSound(sound);
                        setPreviewTab(item.id);
                      }}
                      className={active ? 'chip chip-active !min-h-[34px] !py-1.5 !px-3' : 'chip !min-h-[34px] !py-1.5 !px-3'}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <UiIcon name={item.icon} size={13} color={active ? 'white' : '#5A6270'} />
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Preview Body */}
              <div className="pt-4 min-h-[250px] flex flex-col justify-between gap-4">
                {previewTab === 'overview' && (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3.5">
                        <p className="text-[11px] text-[#6B7280] font-medium">Headcount</p>
                        <p className="font-display font-bold text-xl text-[#374151] tabular mt-1">
                          124
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3.5">
                        <p className="text-[11px] text-[#6B7280] font-medium">Present Rate</p>
                        <p className="font-display font-bold text-xl text-[#374151] tabular mt-1">
                          95.8%
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3.5">
                        <p className="text-[11px] text-[#6B7280] font-medium">Open Queue</p>
                        <p className="font-display font-bold text-xl text-[#374151] tabular mt-1">
                          4
                        </p>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-4">
                      <div className="flex items-center justify-between text-xs mb-3">
                        <span className="font-semibold text-[#374151]">Weekly Attendance Snapshot</span>
                        <span className="text-[#6B7280] tabular">Mon–Fri</span>
                      </div>
                      <div className="grid grid-cols-5 gap-2.5 items-end h-[88px]">
                        {ATTENDANCE_SAMPLE.map((row) => (
                          <div key={row.day} className="flex flex-col items-center gap-1.5 h-full justify-end">
                            <div
                              className="w-full rounded-t-lg bg-[#5A6270] transition-all duration-300"
                              style={{ height: `${Math.max(24, row.pct - 20)}%` }}
                            />
                            <span className="text-[11px] text-[#6B7280] tabular">{row.day}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {previewTab === 'directory' && (
                  <div className="divide-y divide-[#ECEFF3]">
                    {[
                      { name: 'Clara Lin', role: 'Staff Engineer · Engineering', loc: 'Singapore', status: 'Active' },
                      { name: 'Jonas Meyer', role: 'Product Lead · Design', loc: 'Berlin', status: 'Active' },
                      { name: 'Amara Okafor', role: 'People Partner · HR', loc: 'London', status: 'On Leave' },
                    ].map((person) => (
                      <div key={person.name} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[#374151]">{person.name}</p>
                          <p className="text-xs text-[#6B7280]">
                            {person.role} · {person.loc}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-[#5A6270]">{person.status}</span>
                      </div>
                    ))}
                  </div>
                )}

                {previewTab === 'leave' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3">
                        <p className="text-[11px] text-[#6B7280]">Annual Balance</p>
                        <p className="font-display font-bold text-lg text-[#374151] tabular mt-0.5">
                          18 days
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3">
                        <p className="text-[11px] text-[#6B7280]">Sick Balance</p>
                        <p className="font-display font-bold text-lg text-[#374151] tabular mt-0.5">
                          7 days
                        </p>
                      </div>
                      <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3">
                        <p className="text-[11px] text-[#6B7280]">Casual Balance</p>
                        <p className="font-display font-bold text-lg text-[#374151] tabular mt-0.5">
                          5 days
                        </p>
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#374151]">Annual Leave · 3 days</p>
                        <p className="text-xs text-[#6B7280]">Auto-adjusts team balance on approval</p>
                      </div>
                      <span className="text-xs font-semibold text-[#5A6270]">Approved</span>
                    </div>
                  </div>
                )}

                {previewTab === 'payroll' && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#6B7280]">Monthly Net Disbursement</p>
                        <p className="font-display font-bold text-2xl text-[#374151] tabular mt-0.5">
                          $248,400
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#5A6270]">Itemized Payslips</span>
                    </div>
                    <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3.5 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#6B7280]">Gross Compensation</span>
                        <span className="font-semibold text-[#374151] tabular">$310,500</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#6B7280]">Withholding Tax</span>
                        <span className="font-semibold text-[#374151] tabular">$62,100</span>
                      </div>
                    </div>
                  </div>
                )}

                {previewTab === 'travel' && (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#374151]">Partner Summit Itinerary</p>
                        <span className="text-xs font-semibold text-[#5A6270] tabular">$1,420</span>
                      </div>
                      <p className="text-xs text-[#6B7280]">
                        Route: SIN → SFO · Direct flight &amp; 3-night hotel stay
                      </p>
                      <p className="text-xs text-[#6B7280]">
                        Policy status: Within quarterly department travel allowance
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-3.5 flex items-center justify-between text-xs">
                      <span className="text-[#6B7280]">Approval routing</span>
                      <span className="font-semibold text-[#374151]">Direct Manager → Finance</span>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-[#ECEFF3] flex items-center justify-between text-xs text-[#6B7280]">
                  <span>Consistent on desktop, tablet, and mobile</span>
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={goPrimaryRoute}
                    className="font-semibold text-[#374151] hover:underline"
                  >
                    {sessionUser ? 'Open live workspace →' : 'Launch sign in →'}
                  </button>
                </div>
              </div>
            </GlassCard>
          </div>
        </section>

        {/* Core Capabilities Bento Grid */}
        <section
          id="capabilities"
          className="mx-auto max-w-[1280px] px-4 sm:px-6 py-12 sm:py-16 border-t border-[#E4E7EC]"
        >
          <div className="max-w-2xl mb-8 sm:mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
              01 – 06 · Core Capabilities
            </p>
            <h2 className="font-display font-bold text-[clamp(1.75rem,3vw,2.5rem)] tracking-tight text-[#374151] mt-2 leading-tight">
              Every essential workflow without spreadsheet handoffs.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <GlassCard className="p-6 sm:p-7 lg:col-span-2 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#6B7280] tabular">01</span>
                  <h3 className="font-display font-bold text-xl text-[#374151] mt-1">
                    Workforce Directory &amp; CSV Onboarding
                  </h3>
                </div>
                <div className="kpi-icon">
                  <UiIcon name="users" size={18} />
                </div>
              </div>
              <p className="text-sm text-[#6B7280] leading-relaxed max-w-[62ch]">
                Maintain an organized roster by department, role, location, hire date, and monthly
                compensation. Add team members individually or upload a roster CSV to onboard dozens
                of employees in one step.
              </p>
            </GlassCard>

            <GlassCard className="p-6 sm:p-7 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#6B7280] tabular">02</span>
                  <h3 className="font-display font-bold text-xl text-[#374151] mt-1">
                    Attendance &amp; Status
                  </h3>
                </div>
                <div className="kpi-icon">
                  <UiIcon name="pulse" size={18} />
                </div>
              </div>
              <p className="text-sm text-[#6B7280] leading-relaxed">
                Record daily attendance snapshots and toggle team availability between Active and On
                Leave with clear department breakdowns.
              </p>
            </GlassCard>

            <GlassCard className="p-6 sm:p-7 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#6B7280] tabular">03</span>
                  <h3 className="font-display font-bold text-xl text-[#374151] mt-1">
                    Leave &amp; Live Balances
                  </h3>
                </div>
                <div className="kpi-icon">
                  <UiIcon name="clock" size={18} />
                </div>
              </div>
              <p className="text-sm text-[#6B7280] leading-relaxed">
                Track Annual, Sick, and Casual allowances in real time. Approved requests adjust
                balances and notify requesters automatically.
              </p>
            </GlassCard>

            <GlassCard className="p-6 sm:p-7 lg:col-span-2 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#6B7280] tabular">04</span>
                  <h3 className="font-display font-bold text-xl text-[#374151] mt-1">
                    Automated Payroll Cycles &amp; Itemized Payslips
                  </h3>
                </div>
                <div className="kpi-icon">
                  <UiIcon name="currency" size={18} />
                </div>
              </div>
              <p className="text-sm text-[#6B7280] leading-relaxed max-w-[62ch]">
                Execute monthly payroll directly from verified roster salaries and withholding
                rates. Review historical disbursement trends and export individual payslips in seconds.
              </p>
            </GlassCard>

            <GlassCard className="p-6 sm:p-7 lg:col-span-2 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#6B7280] tabular">05</span>
                  <h3 className="font-display font-bold text-xl text-[#374151] mt-1">
                    Corporate Travel &amp; Synchronized Approvals
                  </h3>
                </div>
                <div className="kpi-icon">
                  <UiIcon name="send" size={18} />
                </div>
              </div>
              <p className="text-sm text-[#6B7280] leading-relaxed max-w-[62ch]">
                Capture trip routes, travel dates, estimated expenses, and notes in structured
                requests that feed straight into manager approval queues alongside leave requests.
              </p>
            </GlassCard>

            <GlassCard className="p-6 sm:p-7 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#6B7280] tabular">06</span>
                  <h3 className="font-display font-bold text-xl text-[#374151] mt-1">
                    Branded Email Alerts
                  </h3>
                </div>
                <div className="kpi-icon">
                  <UiIcon name="mail" size={18} />
                </div>
              </div>
              <p className="text-sm text-[#6B7280] leading-relaxed">
                Deliver clean one-time verification codes, sign-in confirmations, and approval
                updates straight to your team’s inbox.
              </p>
            </GlassCard>
          </div>
        </section>

        {/* Role Workflows Band */}
        <section
          id="workflows"
          className="mx-auto max-w-[1280px] px-4 sm:px-6 py-12 sm:py-16 border-t border-[#E4E7EC]"
        >
          <div className="max-w-2xl mb-8 sm:mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
              Role Workflows
            </p>
            <h2 className="font-display font-bold text-[clamp(1.75rem,3vw,2.5rem)] tracking-tight text-[#374151] mt-2 leading-tight">
              Designed for HR admins, managers, and team members.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                role: 'People Operations',
                summary: 'Keep every employee record, anniversary, and monthly payroll cycle accurate.',
                steps: [
                  'Bulk import employee CSV files with instant validation',
                  'Execute monthly payroll runs and export payslip reports',
                  'Review chronological audit logs across all workspace changes',
                ],
              },
              {
                role: 'Department Managers',
                summary: 'Approve time off and business travel without losing track of team coverage.',
                steps: [
                  'Review unified pending requests from the home dashboard',
                  'Inspect travel routes, costs, and notes before approving',
                  'Trigger instant email notifications upon every decision',
                ],
              },
              {
                role: 'Employees',
                summary: 'Check balances, submit requests, and sign in without password fatigue.',
                steps: [
                  'View live Annual, Sick, and Casual leave allowances',
                  'Submit time-off or trip requests from desktop or mobile',
                  'Register biometric passkeys for one-tap device login',
                ],
              },
            ].map((item) => (
              <GlassCard key={item.role} className="p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div>
                  <h3 className="font-display font-bold text-lg text-[#374151]">{item.role}</h3>
                  <p className="text-sm text-[#6B7280] mt-2 leading-relaxed">{item.summary}</p>
                </div>
                <ul className="space-y-2.5 pt-4 border-t border-[#ECEFF3] text-xs text-[#4B5563]">
                  {item.steps.map((step) => (
                    <li key={step} className="flex items-start gap-2">
                      <span className="mt-0.5 text-[#5A6270] shrink-0">
                        <UiIcon name="check" size={14} />
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            ))}
          </div>
        </section>

        {/* Enterprise Access & Security */}
        <section
          id="security"
          className="mx-auto max-w-[1280px] px-4 sm:px-6 py-12 sm:py-16 border-t border-[#E4E7EC]"
        >
          <GlassCard className="p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-8 lg:gap-12 items-start">
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                  Access &amp; Governance
                </p>
                <h2 className="font-display font-bold text-[clamp(1.65rem,2.8vw,2.25rem)] tracking-tight text-[#374151] leading-tight">
                  Phishing-resistant access for sensitive employee records.
                </h2>
                <p className="text-sm text-[#6B7280] leading-relaxed">
                  Every workspace action is authenticated and confirmed before committing changes to
                  salaries, roster records, or travel budgets.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={goPrimaryRoute}
                    className="btn-primary !px-5 !text-xs"
                  >
                    <UiIcon name="shield" size={15} color="white" />
                    {sessionUser ? 'Manage Passkeys in Profile' : 'Try Passkey & SSO Sign In'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    icon: 'key' as UiIconName,
                    title: 'Biometric Passkeys',
                    detail: 'Register platform authenticators and manage enrolled devices directly from Profile.',
                  },
                  {
                    icon: 'shield' as UiIconName,
                    title: 'Single Sign-On & OTP',
                    detail: 'Sign in with organization Single Sign-On, developer OAuth, or 6-digit email codes.',
                  },
                  {
                    icon: 'checkCircle' as UiIconName,
                    title: 'Action Confirmations',
                    detail: 'Destructive and financial operations prompt clear confirmation dialogs before execution.',
                  },
                  {
                    icon: 'mail' as UiIconName,
                    title: 'Activity & Email Trail',
                    detail: 'Audit every approval, roster import, and login alongside automatic email receipts.',
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-4 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-[#374151]">
                      <UiIcon name={card.icon} size={16} color="#5A6270" />
                      <h3 className="font-display font-bold text-sm">{card.title}</h3>
                    </div>
                    <p className="text-xs text-[#6B7280] leading-relaxed">{card.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </GlassCard>
        </section>

        {/* Conversion: Walkthrough / Contact Form */}
        <section
          id="contact"
          className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 pb-16 sm:pb-20"
        >
          <GlassCard className="p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-8 lg:gap-12 items-start">
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                  Get Started
                </p>
                <h2 className="font-display font-bold text-[clamp(1.65rem,2.8vw,2.25rem)] tracking-tight text-[#374151] leading-tight">
                  Request a guided workspace walkthrough.
                </h2>
                <p className="text-sm text-[#6B7280] leading-relaxed">
                  Share your team size and rollout priorities. Already provisioned? Jump straight
                  into your organization login to register your first passkey or sign in via SSO.
                </p>

                <div className="pt-2 space-y-2.5 text-xs text-[#4B5563]">
                  <p className="flex items-center gap-2">
                    <UiIcon name="check" size={14} color="#5A6270" />
                    <span>First-owner passkey onboarding on clean workspaces</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <UiIcon name="check" size={14} color="#5A6270" />
                    <span>CSV template import ready in under two minutes</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <UiIcon name="check" size={14} color="#5A6270" />
                    <span>Responsive desktop top navigation &amp; mobile bottom dock</span>
                  </p>
                </div>
              </div>

              {inquiryResult ? (
                <div className="rounded-2xl bg-[#F6F7F9] border border-[#E4E7EC] p-6 sm:p-8 text-center space-y-4">
                  <img
                    src="/assets/gifs/bolek-success.gif"
                    alt=""
                    width={64}
                    height={64}
                    className="w-16 h-16 mx-auto rounded-2xl bg-white border border-[#E4E7EC] p-1 object-contain"
                  />
                  <div className="space-y-1.5">
                    <h3 className="font-display font-bold text-lg text-[#374151]">
                      Walkthrough request logged
                    </h3>
                    <p className="text-xs text-[#6B7280] leading-relaxed">
                      Reference ID <span className="font-semibold text-[#374151]">{inquiryResult.id}</span>.{' '}
                      {inquiryResult.emailSent
                        ? 'A confirmation email has been sent to your inbox.'
                        : 'Our team has received your organization details.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      data-sound-handled="true"
                      onClick={goPrimaryRoute}
                      className="btn-primary !text-xs"
                    >
                      Open Workspace Login
                    </button>
                    <button
                      type="button"
                      data-sound-handled="true"
                      onClick={() => {
                        playNoticeSound(sound);
                        setInquiryResult(null);
                      }}
                      className="btn-ghost !text-xs"
                    >
                      Submit Another Request
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleInquirySubmit} noValidate className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block text-xs font-semibold text-[#6B7280]">
                      Full Name
                      <input
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Clara Lin"
                        className="field mt-1.5"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-[#6B7280]">
                      Work Email
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="clara@company.com"
                        className="field mt-1.5"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block text-xs font-semibold text-[#6B7280]">
                      Organization
                      <input
                        required
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Northbridge Labs"
                        className="field mt-1.5"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-[#6B7280]">
                      Team Size
                      <select
                        value={teamSize}
                        onChange={(e) => setTeamSize(e.target.value)}
                        className="field mt-1.5"
                      >
                        <option value="1-24">1 – 24 employees</option>
                        <option value="25-100">25 – 100 employees</option>
                        <option value="101-500">101 – 500 employees</option>
                        <option value="500+">500+ employees</option>
                      </select>
                    </label>
                  </div>

                  <label className="block text-xs font-semibold text-[#6B7280]">
                    Notes (Optional)
                    <textarea
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Payroll schedules, leave policies, or SSO onboarding questions…"
                      className="field mt-1.5 !h-auto resize-none"
                    />
                  </label>

                  {formError && (
                    <p
                      role="alert"
                      className="text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2"
                    >
                      <UiIcon name="alert" size={14} />
                      <span>{formError}</span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-[#6B7280]">
                      Direct response for HR and IT teams.
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      aria-busy={submitting}
                      data-sound-handled="true"
                      className="btn-primary !px-6"
                    >
                      {submitting ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-block animate-spin">
                            <UiIcon name="loader" size={15} color="white" />
                          </span>
                          Sending…
                        </span>
                      ) : (
                        <>
                          <UiIcon name="send" size={15} color="white" />
                          Request Walkthrough
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </GlassCard>
        </section>
      </main>

      {/* Interactive Doodle Crew Footer aligned to Bolek HRIS light slate-gray theme */}
      <div className="w-full border-t border-[#E4E7EC]">
        <DoodleCrewFooter
          wordmark="BOLEK"
          brand="Bolek HRIS"
          blurb="Calm people operations for modern teams — employee directory, attendance, leave balances, payroll runs, and travel in one workspace."
          tagline="Built for clarity from first hire to monthly payroll."
          crew={BOLEK_CREW}
          columns={[
            {
              title: 'Platform',
              links: [
                { label: 'Overview', href: '#top' },
                { label: 'Capabilities', href: '#capabilities' },
                { label: 'Role Workflows', href: '#workflows' },
                { label: 'Request Demo', href: '#contact' },
              ],
            },
            {
              title: 'Modules',
              links: [
                { label: 'People Directory', href: '#capabilities' },
                { label: 'Attendance & Leave', href: '#capabilities' },
                { label: 'Monthly Payroll', href: '#capabilities' },
                { label: 'Corporate Travel', href: '#capabilities' },
              ],
            },
            {
              title: 'Security',
              links: [
                { label: 'Biometric Passkeys', href: '#security' },
                { label: 'Single Sign-On', href: '#security' },
                { label: 'Activity Audit', href: '#security' },
                { label: 'Email Alerts', href: '#security' },
              ],
            },
            {
              title: 'Workspace',
              links: [
                { label: 'Sign In', href: '/login' },
                { label: 'Dashboard', href: '/dashboard' },
                { label: 'Directory', href: '/employees' },
                { label: 'Profile Settings', href: '/profile' },
              ],
            },
          ]}
          onLinkClick={handleFooterLinkClick}
          actions={[
            {
              label: 'Request walkthrough',
              href: '#contact',
              icon: 'plane',
              variant: 'outline',
              onClick: (event) => {
                event.preventDefault();
                scrollToSection('contact');
              },
            },
            {
              label: sessionUser ? 'Open workspace' : 'Sign in to workspace',
              icon: 'sparkle',
              variant: 'solid',
              onClick: goPrimaryRoute,
            },
          ]}
          copyright="© 2026 Bolek HRIS. Light People Operations Platform."
          legal={[
            { label: 'Security Overview', href: '#security' },
            { label: 'Capabilities', href: '#capabilities' },
          ]}
          socials={[
            { label: sessionUser ? 'Workspace Dashboard' : 'Workspace Login', href: sessionUser ? '/dashboard' : '/login' },
            { label: 'Request Demo', href: '#contact' },
          ]}
          preset="auto"
          palette={{
            background: '#F4F6F9',
            ink: '#374151',
            accent: '#5A6270',
          }}
          fontFamily="'Sora', ui-sans-serif, system-ui, sans-serif"
          serifFamily="'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif"
          doodles={['sparkle', 'star', 'plane', 'spiral', 'bolt', 'heart']}
          doodleCount={10}
          height="740px"
        />
      </div>
    </div>
  );
}
