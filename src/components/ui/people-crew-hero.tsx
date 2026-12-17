import * as React from 'react';

/**
 * People Crew Hero — a hand-drawn HR & people sketchbook stage matching
 * DoodleCrewFooter's ink-boil, pointer-gaze, click-to-hop, and drifting
 * HR doodle physics, tailored to employees, leave, payroll, and travel.
 */

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

type Seat = 'front' | 'top' | 'behind';

const layoutWord = (
  advances: number[],
  tracking: number,
  fontSize: number,
): { x: number[]; w: number[]; width: number } => {
  const x: number[] = [];
  const w: number[] = [];
  let at = 0;
  const gap = (Number.isFinite(tracking) ? tracking : 0) * fontSize;
  for (let i = 0; i < advances.length; i++) {
    const a = Number.isFinite(advances[i]) && advances[i] > 0 ? advances[i] : 0;
    x.push(at);
    w.push(a);
    at += a + (i < advances.length - 1 ? gap : 0);
  }
  return { x, w, width: Math.max(0, at) };
};

const seatPoint = (
  seat: Seat,
  letterX: number,
  letterW: number,
  cap: number,
  offset: number,
  scale: number,
): { x: number; y: number } => {
  const x = letterX + letterW * (0.5 + (Number.isFinite(offset) ? offset : 0));
  if (seat === 'top') return { x, y: -cap };
  if (seat === 'behind') return { x, y: -cap + 30 * scale };
  return { x, y: 0 };
};

const lookAt = (
  ex: number,
  ey: number,
  tx: number,
  ty: number,
  max: number,
  reach: number,
): { x: number; y: number } => {
  const dx = tx - ex;
  const dy = ty - ey;
  const d = Math.hypot(dx, dy);
  if (!Number.isFinite(d) || d < 1e-6 || max <= 0) return { x: 0, y: 0 };
  const k = (max * Math.min(1, d / Math.max(1e-6, reach))) / d;
  return { x: dx * k, y: dy * k };
};

type Floater = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  fall: number;
  phase: number;
  pop: number;
};

const stepFloater = (
  f: Floater,
  dt: number,
  t: number,
  w: number,
  h: number,
  px: number,
  py: number,
  radius: number,
  rand: () => number,
): Floater => {
  const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  const m = 40;
  if (f.pop > 0) {
    f.pop -= step;
    if (f.pop <= 0) {
      f.pop = 0;
      f.x = rand() * w;
      f.y = -m;
      f.vx = 0;
      f.vy = f.fall;
    }
    return f;
  }
  const sway = Math.sin(t * 0.7 + f.phase) * 12;
  if (Number.isFinite(px) && Number.isFinite(py) && radius > 0) {
    const dx = f.x - px;
    const dy = f.y - py;
    const d = Math.hypot(dx, dy);
    if (d < radius && d > 0.01) {
      const k = (1 - d / radius) * (1 - d / radius) * 2400;
      f.vx += (dx / d) * k * step;
      f.vy += (dy / d) * k * step;
      f.vr += (dx > 0 ? 1 : -1) * k * 0.004 * step;
    }
  }
  const ease = Math.min(1, step * 2.4);
  f.vx += (sway - f.vx) * ease;
  f.vy += (f.fall - f.vy) * ease;
  f.vr += (Math.sin(f.phase * 3) * 16 - f.vr) * Math.min(1, step * 0.8);
  f.x += f.vx * step;
  f.y += f.vy * step;
  f.rot = (f.rot + f.vr * step) % 360;
  if (f.y > h + m) {
    f.y = -m;
    f.x = rand() * w;
  } else if (f.y < -m * 3) {
    f.y = h + m;
  }
  if (f.x < -m) f.x = w + m;
  else if (f.x > w + m) f.x = -m;
  return f;
};

const timeline = (letters: number, crew: number) => {
  const L = Math.max(0, Math.floor(letters) || 0);
  const C = Math.max(0, Math.floor(crew) || 0);
  const letter = (i: number) => 90 + i * 65;
  const crewStart = letter(Math.max(0, L - 1)) + 260;
  const member = (j: number) => crewStart + j * 100;
  const doodles = crewStart + Math.max(0, C - 1) * 90 * 0.4;
  return { ground: 30, letter, crewStart, member, doodles };
};

export type PeopleCrewKind =
  | 'hrPartner'
  | 'laptopDev'
  | 'payrollLead'
  | 'manager'
  | 'newHire'
  | 'travelOps';

export type HrDoodleKind =
  | 'badge'
  | 'calendar'
  | 'payslip'
  | 'plane'
  | 'briefcase'
  | 'coffee'
  | 'checkseal'
  | 'sparkle';

export interface PeopleCrewMember {
  kind: PeopleCrewKind;
  letter: number;
  seat?: Seat;
  offset?: number;
  scale?: number;
  flip?: boolean;
  name?: string;
  role?: string;
  says?: string;
}

export interface PeopleCrewHeroProps {
  wordmark?: string;
  crew?: PeopleCrewMember[];
  doodles?: HrDoodleKind[];
  doodleCount?: number;
  fontFamily?: string;
  tracking?: number;
  interactive?: boolean;
  onMemberPoke?: (member: PeopleCrewMember) => void;
  onDoodlePop?: (kind: HrDoodleKind) => void;
  className?: string;
}

const DEFAULT_PEOPLE_CREW: PeopleCrewMember[] = [
  {
    kind: 'hrPartner',
    letter: 0,
    seat: 'front',
    offset: -0.34,
    scale: 0.96,
    name: 'Elena',
    role: 'People Partner',
    says: '3 new hires onboarded cleanly.',
  },
  {
    kind: 'laptopDev',
    letter: 1,
    seat: 'top',
    offset: 0.04,
    scale: 0.96,
    name: 'Marcus',
    role: 'Staff Engineer',
    says: 'Passkey sign-in took 1 second.',
  },
  {
    kind: 'payrollLead',
    letter: 2,
    seat: 'front',
    offset: 0.03,
    scale: 0.96,
    name: 'Priya',
    role: 'Payroll Lead',
    says: 'Monthly payslips verified & issued.',
  },
  {
    kind: 'manager',
    letter: 3,
    seat: 'top',
    offset: -0.05,
    scale: 0.95,
    name: 'David',
    role: 'Team Manager',
    says: 'Leave queue approved before noon.',
  },
  {
    kind: 'newHire',
    letter: 4,
    seat: 'front',
    offset: 0.14,
    scale: 0.95,
    name: 'Kai',
    role: 'New Team Member',
    says: 'Day one! Leave balances synced.',
  },
  {
    kind: 'travelOps',
    letter: 5,
    seat: 'behind',
    offset: 0,
    scale: 0.96,
    name: 'Sofia',
    role: 'Travel Ops',
    says: 'Berlin summit itinerary approved.',
  },
];

const DEFAULT_HR_DOODLES: HrDoodleKind[] = [
  'badge',
  'calendar',
  'payslip',
  'plane',
  'briefcase',
  'coffee',
  'checkseal',
  'sparkle',
];

const ACCENT_FILL = {
  warm: '#FDE68A',
  gold: '#F59E0B',
  slateLight: '#E5E7EB',
  slateMid: '#9CA3AF',
  slateDark: '#5A6270',
  sage: '#D1FAE5',
  sky: '#DBEAFE',
};

type Eye = { x: number; y: number; r: number; pupil: number; max: number };
type Art = {
  k: number;
  box: { l: number; r: number; t: number; b: number };
  eyes: Eye[];
  seat: Seat;
  body: (hatch: string) => React.ReactNode;
  front?: () => React.ReactNode;
  idle?: string;
};

const ART: Record<PeopleCrewKind, Art> = {
  // People Partner holding onboarding clipboard
  hrPartner: {
    k: 1,
    box: { l: -50, r: 44, t: -128, b: 5 },
    seat: 'front',
    eyes: [
      { x: -6.5, y: -82, r: 4.4, pupil: 2.2, max: 1.8 },
      { x: 6.5, y: -82, r: 4.4, pupil: 2.2, max: 1.8 },
    ],
    body: (hatch) => (
      <>
        <ellipse className="pch-shadow" cx="0" cy="2" rx="34" ry="4" />
        {/* Hair bun */}
        <circle cx="0" cy="-108" r="9.5" className="a" />
        {/* Legs & shoes */}
        <path d="M-12 -22 L-12 -2 L-4 -2 L-3 -22 Z" />
        <path d="M3 -22 L4 -2 L12 -2 L12 -22 Z" />
        <path className="k" d="M-16 0 C-16 -5 -3 -5 -3 0 Z M3 0 C3 -5 16 -5 16 0 Z" />
        {/* Tailored blazer torso */}
        <path d="M-21 -22 C-24 -44 -20 -64 -10 -68 L10 -68 C20 -64 24 -44 21 -22 Z" className="a" />
        <path
          d="M8 -67 C18 -60 22 -42 20 -22 L11 -22 C13 -42 11 -58 5 -67 Z"
          fill={hatch}
          stroke="none"
        />
        {/* Crisp shirt V-neck & ID badge */}
        <path d="M-6 -68 L0 -52 L6 -68 Z" />
        <rect x="4" y="-48" width="11" height="14" rx="2" />
        <path className="n thin" d="M7 -43 h5 M7 -39 h4" />
        {/* Clipboard arm + HR clipboard */}
        <path className="n" d="M-18 -60 C-30 -56 -34 -44 -28 -36" />
        <rect x="-46" y="-58" width="22" height="28" rx="3" />
        <rect x="-39" y="-61" width="8" height="5" rx="1.5" className="a" />
        <path className="n thin" d="M-41 -48 h12 M-41 -42 h12 M-41 -36 h8" />
        {/* Right arm */}
        <path className="n" d="M18 -60 C27 -52 28 -38 22 -30" />
        <circle cx="22" cy="-29" r="3.6" />
        {/* Head & hair */}
        <path d="M-19 -84 C-20 -101 -10 -106 0 -106 C10 -106 20 -101 19 -84" className="k" />
        <circle cx="-18" cy="-82" r="3.5" />
        <circle cx="18" cy="-82" r="3.5" />
        <circle cx="0" cy="-83" r="17.5" />
        <path className="k" d="M-17 -89 C-11 -101 11 -101 17 -89 C10 -93 -10 -93 -17 -89 Z" />
        {/* Glasses rims & warm smile */}
        <circle className="n thin" cx="-6.5" cy="-82" r="5.8" />
        <circle className="n thin" cx="6.5" cy="-82" r="5.8" />
        <path className="n thin" d="M-0.7 -82 h1.4" />
        <path className="n" d="M-4.5 -73 C-2 -70 2 -70 4.5 -73" />
      </>
    ),
  },

  // Staff Engineer sitting on top with laptop & headphones
  laptopDev: {
    k: 1.18,
    box: { l: -32, r: 34, t: -92, b: 40 },
    seat: 'top',
    eyes: [
      { x: -6, y: -58, r: 4.1, pupil: 2.1, max: 1.7 },
      { x: 6, y: -58, r: 4.1, pupil: 2.1, max: 1.7 },
    ],
    body: (hatch) => (
      <>
        {/* Dangling legs */}
        <path d="M-15 -6 L-4 -6 C-4 8 -6 20 -7 29 L-16 29 C-16 17 -16 6 -15 -6 Z" />
        <path d="M4 -6 L15 -6 C17 6 19 16 21 26 L12 29 C10 17 6 6 4 -6 Z" />
        <path
          d="M4 -6 L15 -6 C17 6 19 16 21 26 L12 29 C10 17 6 6 4 -6 Z"
          fill={hatch}
          stroke="none"
        />
        <path className="k" d="M-18 29 C-21 33 -20 38 -14 39 L-3 39 C1 38 -1 33 -6 29 Z" />
        <path className="k" d="M11 28 C8 33 10 38 16 38 L25 36 C28 34 26 29 21 26 Z" />
        {/* Sweater */}
        <path d="M-20 -4 C-22 -20 -18 -38 -10 -44 L10 -44 C18 -38 22 -20 20 -4 Z" />
        <path
          d="M10 -42 C18 -35 21 -20 19 -5 L11 -5 C13 -19 11 -32 6 -42 Z"
          fill={hatch}
          stroke="none"
        />
        {/* Laptop resting on lap */}
        <path d="M-14 -12 L14 -12 L19 -28 L-9 -28 Z" className="a" />
        <path d="M-16 -12 L16 -12 L18 -8 L-14 -8 Z" />
        <circle cx="5" cy="-20" r="2.2" className="pch-paperfill" />
        {/* Arms typing */}
        <path className="n" d="M-18 -36 C-26 -28 -25 -16 -14 -13" />
        <path className="n" d="M18 -36 C25 -28 24 -17 14 -13" />
        {/* Headphones band & cups */}
        <path className="n thick" d="M-19 -60 C-19 -83 19 -83 19 -60" />
        <rect x="-22" y="-65" width="6" height="12" rx="3" className="a" />
        <rect x="16" y="-65" width="6" height="12" rx="3" className="a" />
        {/* Head & curly top */}
        <circle cx="0" cy="-60" r="16.5" />
        <path className="k" d="M-14 -69 C-12 -79 -3 -81 2 -76 C7 -82 15 -78 14 -68 C7 -73 -6 -73 -14 -69 Z" />
        <path className="n" d="M-4 -49 C-1.5 -46.5 1.5 -46.5 4 -49" />
      </>
    ),
  },

  // Payroll Lead holding itemized payslip ledger
  payrollLead: {
    k: 1.02,
    box: { l: -46, r: 48, t: -124, b: 5 },
    seat: 'front',
    eyes: [
      { x: -6.5, y: -82, r: 4.3, pupil: 2.1, max: 1.8 },
      { x: 6.5, y: -82, r: 4.3, pupil: 2.1, max: 1.8 },
    ],
    body: (hatch) => (
      <>
        <ellipse className="pch-shadow" cx="0" cy="2" rx="34" ry="4" />
        {/* Hair backdrop */}
        <path d="M-21 -86 C-23 -66 -18 -60 -13 -60 L13 -60 C18 -60 23 -66 21 -86 C20 -103 10 -108 0 -108 C-10 -108 -20 -103 -21 -86 Z" className="k" />
        {/* Trousers & shoes */}
        <path d="M-12 -22 L-11 -2 L-3 -2 L-3 -22 Z" />
        <path d="M3 -22 L3 -2 L11 -2 L12 -22 Z" />
        <path className="k" d="M-15 0 C-15 -5 -3 -5 -3 0 Z M3 0 C3 -5 15 -5 15 0 Z" />
        {/* Cardigan & collared blouse */}
        <path d="M-20 -22 C-23 -44 -19 -63 -9 -67 L9 -67 C19 -63 23 -44 20 -22 Z" />
        <path
          d="M7 -66 C17 -60 21 -43 19 -22 L11 -22 C12 -42 10 -57 4 -66 Z"
          fill={hatch}
          stroke="none"
        />
        <path className="n" d="M0 -66 V-22" />
        {/* Payslip sheet held on right */}
        <path className="n" d="M17 -58 C27 -52 30 -42 26 -35" />
        <rect x="20" y="-60" width="23" height="30" rx="2.5" />
        <path className="n thin" d="M25 -50 h13 M25 -44 h13 M25 -38 h9" />
        <circle cx="34" cy="-37" r="3.2" className="a" />
        {/* Left arm */}
        <path className="n" d="M-17 -58 C-26 -50 -27 -37 -21 -29" />
        <circle cx="-21" cy="-28" r="3.5" />
        {/* Face */}
        <circle cx="0" cy="-83" r="17" />
        <path className="k" d="M-16 -89 C-6 -96 8 -96 16 -88 C9 -98 -9 -100 -16 -89 Z" />
        <path className="n" d="M-4 -73 C-1.5 -70.5 1.5 -70.5 4 -73" />
      </>
    ),
  },

  // Team Manager sitting on top with lanyard & coffee mug
  manager: {
    k: 1.18,
    box: { l: -34, r: 36, t: -90, b: 40 },
    seat: 'top',
    eyes: [
      { x: -6, y: -58, r: 4.1, pupil: 2.1, max: 1.7 },
      { x: 6, y: -58, r: 4.1, pupil: 2.1, max: 1.7 },
    ],
    idle: 'pch-sway',
    body: (hatch) => (
      <>
        {/* Legs */}
        <path d="M-15 -6 L-4 -6 C-4 8 -6 20 -7 29 L-16 29 C-16 17 -16 6 -15 -6 Z" />
        <path d="M4 -6 L15 -6 C17 6 19 16 21 26 L12 29 C10 17 6 6 4 -6 Z" />
        <path
          d="M4 -6 L15 -6 C17 6 19 16 21 26 L12 29 C10 17 6 6 4 -6 Z"
          fill={hatch}
          stroke="none"
        />
        <path className="k" d="M-18 29 C-21 33 -20 38 -14 39 L-3 39 C1 38 -1 33 -6 29 Z" />
        <path className="k" d="M11 28 C8 33 10 38 16 38 L25 36 C28 34 26 29 21 26 Z" />
        {/* Collared shirt & tie */}
        <path d="M-20 -4 C-22 -20 -18 -38 -10 -44 L10 -44 C18 -38 22 -20 20 -4 Z" />
        <path d="M-3 -44 L3 -44 L2 -22 L0 -18 L-2 -22 Z" className="a" />
        {/* Arms + coffee mug */}
        <path className="n" d="M-18 -36 C-26 -29 -27 -17 -22 -10" />
        <circle cx="-22" cy="-8" r="3.5" />
        <path className="n" d="M18 -36 C26 -30 28 -20 24 -14" />
        <rect x="20" y="-22" width="12" height="13" rx="2" />
        <path className="n" d="M32 -19 C36 -19 36 -12 32 -12" />
        <path className="n thin" d="M24 -26 C23 -29 26 -31 25 -34 M28 -26 C27 -29 30 -31 29 -34" />
        {/* Head & swept hair */}
        <circle cx="-16" cy="-58" r="3.5" />
        <circle cx="16" cy="-58" r="3.5" />
        <circle cx="0" cy="-60" r="16.5" />
        <path className="k" d="M-16 -67 C-12 -82 10 -83 16 -68 C10 -73 -8 -74 -16 -67 Z" />
        <path className="n" d="M-4 -49 C-1.5 -46.5 1.5 -46.5 4 -49" />
      </>
    ),
  },

  // New Hire waving warmly with welcome lanyard
  newHire: {
    k: 1,
    box: { l: -44, r: 44, t: -124, b: 5 },
    seat: 'front',
    eyes: [
      { x: -6.5, y: -81, r: 4.3, pupil: 2.1, max: 1.8 },
      { x: 6.5, y: -81, r: 4.3, pupil: 2.1, max: 1.8 },
    ],
    idle: 'pch-bob',
    body: (hatch) => (
      <>
        <ellipse className="pch-shadow" cx="0" cy="2" rx="32" ry="4" />
        {/* Legs & shoes */}
        <path d="M-12 -22 L-11 -2 L-3 -2 L-3 -22 Z" />
        <path d="M3 -22 L3 -2 L11 -2 L12 -22 Z" />
        <path className="k" d="M-15 0 C-15 -5 -3 -5 -3 0 Z M3 0 C3 -5 15 -5 15 0 Z" />
        {/* Hoodie + lanyard */}
        <path d="M-20 -22 C-23 -43 -19 -62 -9 -67 L9 -67 C19 -62 23 -43 20 -22 Z" />
        <path
          d="M8 -66 C17 -59 21 -43 19 -22 L11 -22 C13 -41 11 -56 5 -66 Z"
          fill={hatch}
          stroke="none"
        />
        <path className="n thin" d="M-6 -67 L0 -51 L6 -67" />
        <rect x="-5" y="-51" width="10" height="13" rx="2" className="a" />
        {/* Left waving hand */}
        <path className="n" d="M-18 -58 C-30 -66 -35 -80 -31 -91" />
        <circle cx="-31" cy="-93" r="4" />
        <path className="n thin" d="M-38 -96 l-3 -3 M-24 -97 l3 -3" />
        {/* Right arm */}
        <path className="n" d="M18 -58 C26 -50 27 -37 21 -29" />
        <circle cx="21" cy="-28" r="3.5" />
        {/* Head & cap/beanie */}
        <circle cx="-17" cy="-81" r="3.5" />
        <circle cx="17" cy="-81" r="3.5" />
        <circle cx="0" cy="-82" r="17" />
        <path d="M-16 -90 C-15 -107 15 -107 16 -90 Z" className="a" />
        <path className="n thick" d="M-16 -90 H16" />
        <path className="n" d="M-5 -72 C-2 -69 2 -69 5 -72" />
      </>
    ),
  },

  // Travel Ops peeking from behind final E with boarding pass
  travelOps: {
    k: 1.24,
    box: { l: -34, r: 38, t: -76, b: 0 },
    seat: 'behind',
    eyes: [
      { x: -7, y: -44, r: 5, pupil: 2.4, max: 2.2 },
      { x: 7, y: -44, r: 5, pupil: 2.4, max: 2.2 },
    ],
    idle: 'pch-bob',
    body: (hatch) => (
      <>
        {/* Boarding pass held above letter */}
        <g transform="translate(26 -46) rotate(14)">
          <rect x="-8" y="-12" width="16" height="22" rx="2" />
          <path className="n thin" d="M-4 -6 h8 M-4 -1 h8 M-4 4 h5" />
        </g>
        {/* Shoulders + head */}
        <path d="M-22 -12 L-22 -40 C-22 -58 -12 -67 0 -67 C12 -67 22 -58 22 -40 L22 -12 Z" />
        <path
          d="M12 -60 C19 -54 22 -45 22 -35 L22 -14 L14 -12 L14 -35 C14 -45 14 -54 12 -60 Z"
          fill={hatch}
          stroke="none"
        />
        <path className="k" d="M-19 -51 C-14 -66 14 -66 19 -51 C11 -56 -11 -56 -19 -51 Z" />
        <path className="n" d="M-5 -32 C-2 -29 2 -29 5 -32" />
      </>
    ),
    front: () => (
      <>
        <path d="M-23 -31 C-25 -37 -19 -41 -15 -37 C-13 -41 -8 -40 -8 -35 L-9 -29 C-13 -27 -20 -27 -23 -31 Z" />
        <path d="M23 -31 C25 -37 19 -41 15 -37 C13 -41 8 -40 8 -35 L9 -29 C13 -27 20 -27 23 -31 Z" />
      </>
    ),
  },
};

const HrDoodle = ({ kind }: { kind: HrDoodleKind }) => {
  switch (kind) {
    case 'badge':
      return (
        <>
          <rect x="-10" y="-8" width="20" height="22" rx="3" fill="#FFFFFF" />
          <path fill="none" d="M-4 -8 V-13 H4 V-8" />
          <circle cx="-3" cy="1" r="3" fill={ACCENT_FILL.slateLight} />
          <path fill="none" strokeWidth="1.5" d="M3 -1 h4 M3 3 h4 M-6 9 h12" />
        </>
      );
    case 'calendar':
      return (
        <>
          <rect x="-11" y="-9" width="22" height="21" rx="3" fill="#FFFFFF" />
          <path fill={ACCENT_FILL.slateDark} d="M-11 -9 H11 V-3 H-11 Z" />
          <path fill="none" d="M-5 -12 V-7 M5 -12 V-7" />
          <path fill="none" strokeWidth="1.8" d="M-4 4 L-1 7 L5 0" />
        </>
      );
    case 'payslip':
      return (
        <>
          <path fill="#FFFFFF" d="M-10 -12 H10 V12 L6 9 L2 12 L-2 9 L-6 12 L-10 9 Z" />
          <path fill="none" strokeWidth="1.5" d="M0 -6 V5 M3 -4 C1 -5 -3 -5 -3 -2 C-3 0 3 0 3 2 C3 4 -1 4 -3 3" />
        </>
      );
    case 'plane':
      return (
        <>
          <path fill="#FFFFFF" d="M-13 -1 L13 -10 L4 12 L0 3 Z" />
          <path fill="none" d="M0 3 L13 -10 M0 3 L-2 9 L2 5" />
        </>
      );
    case 'briefcase':
      return (
        <>
          <rect x="-12" y="-6" width="24" height="17" rx="3" fill={ACCENT_FILL.slateLight} />
          <path fill="none" d="M-5 -6 V-11 H5 V-6 M-12 2 H12" />
          <rect x="-2" y="0" width="4" height="4" rx="1" fill="#FFFFFF" />
        </>
      );
    case 'coffee':
      return (
        <>
          <rect x="-8" y="-4" width="15" height="15" rx="3" fill={ACCENT_FILL.warm} />
          <path fill="none" d="M7 -1 C12 -1 12 7 7 7" />
          <path fill="none" strokeWidth="1.4" d="M-3 -8 C-4 -11 -1 -12 -2 -14 M2 -8 C1 -11 4 -12 3 -14" />
        </>
      );
    case 'checkseal':
      return (
        <>
          <circle cx="0" cy="0" r="11" fill={ACCENT_FILL.sage} />
          <path fill="none" strokeWidth="2.2" d="M-5 0.5 L-1.5 4 L5.5 -4" />
        </>
      );
    case 'sparkle':
      return (
        <path
          fill={ACCENT_FILL.sky}
          d="M0 -13 C1 -4 4 -1 13 0 C4 1 1 4 0 13 C-1 4 -4 1 -13 0 C-4 -1 -1 -4 0 -13 Z"
        />
      );
  }
};

type Metrics = { advances: number[]; cap: number };

const FONT_SIZE = 200;
const DEFAULT_FONT =
  "'Sora', 'Arial Black', 'Inter Display', ui-sans-serif, system-ui, sans-serif";

const estimate = (word: string): Metrics => ({
  advances: Array.from(word).map(
    (c) => (c === ' ' ? 0.3 : /[IJ1]/.test(c) ? 0.42 : /[MW]/.test(c) ? 0.98 : 0.74) * FONT_SIZE,
  ),
  cap: 0.73 * FONT_SIZE,
});

const measure = (word: string, family: string): Metrics | null => {
  if (typeof document === 'undefined') return null;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  ctx.font = '900 ' + FONT_SIZE + 'px ' + family;
  const chars = Array.from(word);
  const advances: number[] = [];
  let prev = 0;
  for (let i = 0; i < chars.length; i++) {
    const wNow = ctx.measureText(chars.slice(0, i + 1).join('')).width;
    advances.push(wNow - prev);
    prev = wNow;
  }
  const m = ctx.measureText(word.replace(/\s/g, '') || 'H');
  const cap = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : 0.73 * FONT_SIZE;
  return { advances, cap };
};

const useIso = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

export default function PeopleCrewHero({
  wordmark = 'PEOPLE',
  crew = DEFAULT_PEOPLE_CREW,
  doodles = DEFAULT_HR_DOODLES,
  doodleCount = 10,
  fontFamily = DEFAULT_FONT,
  tracking = -0.02,
  interactive = true,
  onMemberPoke,
  onDoodlePop,
  className,
}: PeopleCrewHeroProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const word = wordmark.toUpperCase();
  const chars = React.useMemo(() => Array.from(word), [word]);

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const worldRef = React.useRef<HTMLDivElement | null>(null);
  const crewLayerRefs = React.useRef<(SVGGElement | null)[]>([]);
  const eyeRefs = React.useRef<
    { blink: SVGGElement | null; pupil: SVGGElement | null }[][]
  >([]);
  const doodleRefs = React.useRef<(HTMLDivElement | null)[]>([]);

  const [metrics, setMetrics] = React.useState(() => estimate(word));
  const [play, setPlay] = React.useState(true);
  const [reduced, setReduced] = React.useState(false);
  const [talking, setTalking] = React.useState(-1);
  const [hopping, setHopping] = React.useState(-1);
  const talkTimer = React.useRef(0);

  useIso(() => {
    const run = () => {
      const m = measure(word, fontFamily);
      if (m) setMetrics(m);
    };
    run();
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts) return;
    let alive = true;
    fonts.ready.then(() => alive && run());
    fonts.addEventListener?.('loadingdone', run);
    return () => {
      alive = false;
      fonts.removeEventListener?.('loadingdone', run);
    };
  }, [word, fontFamily]);

  const layout = React.useMemo(
    () => layoutWord(metrics.advances, tracking, FONT_SIZE),
    [metrics, tracking],
  );
  const cap = metrics.cap;

  const placed = React.useMemo(
    () =>
      crew
        .map((m, i) => {
          const art = ART[m.kind];
          if (!art || !chars.length) return null;
          const li = clamp(Math.floor(m.letter) || 0, 0, chars.length - 1);
          const scale = (cap / 144) * art.k * (m.scale ?? 1);
          const seat = m.seat || art.seat;
          const p = seatPoint(seat, layout.x[li], layout.w[li], cap, m.offset ?? 0, scale);
          return { i, m, art, seat, scale, ...p, flip: m.flip ? -1 : 1 };
        })
        .filter(Boolean) as {
        i: number;
        m: PeopleCrewMember;
        art: Art;
        seat: Seat;
        scale: number;
        x: number;
        y: number;
        flip: number;
      }[],
    [crew, chars.length, layout, cap],
  );

  const view = React.useMemo(() => {
    let l = 0;
    let r = layout.width;
    let t = -cap;
    let b = 30;
    for (const p of placed) {
      const bx = p.flip > 0 ? [p.art.box.l, p.art.box.r] : [-p.art.box.r, -p.art.box.l];
      l = Math.min(l, p.x + bx[0] * p.scale);
      r = Math.max(r, p.x + bx[1] * p.scale);
      t = Math.min(t, p.y + p.art.box.t * p.scale);
      b = Math.max(b, p.y + p.art.box.b * p.scale);
    }
    const pad = 26;
    return { x: l - pad, y: t - pad, w: r - l + pad * 2, h: b - t + pad * 2 };
  }, [layout, placed, cap]);

  const tl = timeline(chars.length, placed.length);

  const ground = React.useMemo(() => {
    const x0 = view.x + 6;
    const x1 = view.x + view.w - 6;
    let d = 'M' + x0.toFixed(1) + ' 6';
    const n = 14;
    for (let k = 1; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n;
      d +=
        ' Q' +
        (x - (x1 - x0) / n / 2).toFixed(1) +
        ' ' +
        (6 + (hash(k * 3.1) - 0.5) * 4.5).toFixed(1) +
        ' ' +
        x.toFixed(1) +
        ' ' +
        (6 + (hash(k * 7.7) - 0.5) * 2).toFixed(1);
    }
    let tufts = '';
    for (let k = 0; k < 20; k++) {
      const x = x0 + 24 + hash(k * 11.3) * (x1 - x0 - 48);
      const s = 0.7 + hash(k * 5.9) * 0.55;
      tufts +=
        'M' +
        x.toFixed(1) +
        ' 6 l' +
        (2 * s).toFixed(1) +
        ' ' +
        (-8 * s).toFixed(1) +
        ' M' +
        (x + 3 * s).toFixed(1) +
        ' 6 l' +
        (1 * s).toFixed(1) +
        ' ' +
        (-11 * s).toFixed(1) +
        ' ';
    }
    const pebbles = Array.from({ length: 8 }, (_, k) => ({
      x: x0 + 42 + hash(k * 17.1) * (x1 - x0 - 84),
      y: 13 + hash(k * 2.3) * 8,
      r: 1.8 + hash(k * 9.4) * 2.2,
    }));
    return { d, tufts, pebbles };
  }, [view]);

  const doodleList = React.useMemo(() => {
    const kinds = doodles.length ? doodles : [];
    const n = kinds.length ? clamp(Math.floor(doodleCount) || 0, 0, 32) : 0;
    return Array.from({ length: n }, (_, k) => ({
      kind: kinds[k % kinds.length],
      size: 24 + hash(k * 4.7) * 12,
      seed: k,
    }));
  }, [doodles, doodleCount]);

  const sim = React.useRef({
    floaters: [] as Floater[],
    w: 0,
    h: 0,
    px: NaN,
    py: NaN,
    inside: false,
    visible: true,
    gaze: [] as {
      x: number;
      y: number;
      tx: number;
      ty: number;
      next: number;
      blinkAt: number;
      blink: number;
    }[],
    seed: 11,
    start: typeof performance !== 'undefined' ? performance.now() : 0,
  });

  const paintDoodles = React.useCallback(() => {
    const s = sim.current;
    const k = clamp(s.w / 1100, 0.58, 1);
    for (let i = 0; i < s.floaters.length; i++) {
      const el = doodleRefs.current[i];
      const f = s.floaters[i];
      if (!el || !f) continue;
      let sc = k;
      let op = 1;
      if (f.pop > 0) {
        const age = 1.4 - f.pop;
        sc = k * (1 + Math.min(1, age / 0.3) * 0.65);
        op = Math.max(0, 1 - age / 0.3);
      }
      el.style.transform =
        'translate3d(' +
        f.x.toFixed(1) +
        'px,' +
        f.y.toFixed(1) +
        'px,0) rotate(' +
        f.rot.toFixed(1) +
        'deg) scale(' +
        sc.toFixed(3) +
        ')';
      el.style.opacity = String(op);
    }
  }, []);

  useIso(() => {
    const el = worldRef.current;
    if (!el) return;
    const s = sim.current;
    const size = () => {
      const r = el.getBoundingClientRect();
      const ow = s.w;
      const oh = s.h;
      s.w = r.width;
      s.h = r.height;
      if (s.floaters.length !== doodleList.length || !ow) {
        s.floaters = doodleList.map((_d, k) => ({
          x:
            (0.05 + 0.9 * ((k + hash(k * 9.1) * 0.8) / Math.max(1, doodleList.length))) *
            r.width,
          y: (0.04 + hash(k * 3.3) * 0.65) * r.height,
          vx: 0,
          vy: 0,
          rot: (hash(k * 1.7) - 0.5) * 44,
          vr: (hash(k * 6.1) - 0.5) * 24,
          fall: 8 + hash(k * 2.9) * 14,
          phase: hash(k * 8.3) * Math.PI * 2,
          pop: 0,
        }));
      } else if (ow && oh) {
        for (const f of s.floaters) {
          f.x *= r.width / ow;
          f.y *= r.height / oh;
        }
      }
      paintDoodles();
    };
    size();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doodleList, paintDoodles]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  React.useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') {
      sim.current.visible = true;
      setPlay(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          sim.current.visible = e.isIntersecting;
          if (e.isIntersecting) setPlay(true);
        }
      },
      { threshold: [0, 0.05] },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const s = sim.current;
    let raf = 0;
    let last = performance.now();
    let boilAt = 0;
    let boil = 0;
    const rand = () => {
      s.seed = (s.seed * 16807) % 2147483647;
      return s.seed / 2147483647;
    };
    const svgPoint = (svg: SVGSVGElement, cx: number, cy: number) => {
      const m = svg.getScreenCTM();
      if (!m) return null;
      const inv = m.inverse();
      return {
        x: inv.a * cx + inv.c * cy + inv.e,
        y: inv.b * cx + inv.d * cy + inv.f,
      };
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!s.visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const svg = svgRef.current;
      const world = worldRef.current;

      let target: null | { x: number; y: number } = null;
      if (svg && s.inside && interactive) target = svgPoint(svg, s.px, s.py);

      for (let c = 0; c < placed.length; c++) {
        const p = placed[c];
        const g = (s.gaze[c] ||= {
          x: 0,
          y: 0,
          tx: 0,
          ty: 0,
          next: 0,
          blinkAt: t + 1.2 + hash(c * 3.7) * 3,
          blink: 0,
        });
        if (!target && t > g.next) {
          const other =
            placed[
              (c + 1 + Math.floor(rand() * Math.max(1, placed.length - 1))) % placed.length
            ];
          if (other && rand() < 0.45) {
            g.tx = other.x;
            g.ty = other.y - 60 * other.scale;
          } else {
            g.tx = p.x + (rand() - 0.5) * 900;
            g.ty = p.y - 80 * p.scale + (rand() - 0.5) * 500;
          }
          g.next = t + 1.4 + rand() * 2.5;
        }
        if (t > g.blinkAt) {
          g.blink = 0.16;
          g.blinkAt = t + 2.4 + rand() * 4;
        }
        g.blink = Math.max(0, g.blink - dt);
        const lid = g.blink > 0 ? 0.12 + (Math.abs(g.blink - 0.08) / 0.08) * 0.88 : 1;
        const eyes = eyeRefs.current[c] || [];
        for (let e = 0; e < p.art.eyes.length; e++) {
          const eye = p.art.eyes[e];
          const ex = p.x + eye.x * p.scale * p.flip;
          const ey = p.y + eye.y * p.scale;
          const tx = target ? target.x : g.tx;
          const ty = target ? target.y : g.ty;
          const o = lookAt(ex, ey, tx, ty, eye.max, 220);
          const ref = eyes[e];
          if (!ref) continue;
          const key = '_o' + e;
          const prev = (g as unknown as Record<string, { x: number; y: number }>)[key] || {
            x: 0,
            y: 0,
          };
          const ease = Math.min(1, dt * (target ? 14 : 6));
          const nx = prev.x + (o.x * p.flip - prev.x) * ease;
          const ny = prev.y + (o.y - prev.y) * ease;
          (g as unknown as Record<string, { x: number; y: number }>)[key] = { x: nx, y: ny };
          if (ref.pupil) {
            ref.pupil.setAttribute(
              'transform',
              'translate(' + nx.toFixed(2) + ' ' + ny.toFixed(2) + ')',
            );
          }
          if (ref.blink) {
            ref.blink.setAttribute(
              'transform',
              'translate(0 ' +
                (eye.y * (1 - lid)).toFixed(2) +
                ') scale(1 ' +
                lid.toFixed(3) +
                ')',
            );
          }
        }
      }

      if (world && s.floaters.length) {
        const started = play && s.start ? now - s.start > tl.doodles || reduced : true;
        if (started) {
          const r = world.getBoundingClientRect();
          const px = s.inside && interactive ? s.px - r.left : NaN;
          const py = s.inside && interactive ? s.py - r.top : NaN;
          if (!reduced) {
            for (const f of s.floaters) {
              stepFloater(f, dt, t, s.w, s.h, px, py, 110, rand);
            }
          }
          paintDoodles();
        }
      }

      if (!reduced && now - boilAt > 130) {
        boilAt = now;
        boil = (boil + 1) % 3;
        const f = 'url(#' + uid + '-boil' + boil + ')';
        for (const el of crewLayerRefs.current) {
          if (el) el.setAttribute('filter', f);
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [placed, play, reduced, interactive, uid, tl.doodles, paintDoodles]);

  React.useEffect(() => () => window.clearTimeout(talkTimer.current), []);

  const onPointerMove = (e: React.PointerEvent) => {
    const s = sim.current;
    s.px = e.clientX;
    s.py = e.clientY;
    s.inside = true;
  };
  const onPointerLeave = () => {
    sim.current.inside = false;
  };

  const poke = (c: number) => {
    if (!interactive) return;
    setTalking(c);
    setHopping(-1);
    requestAnimationFrame(() => setHopping(c));
    window.clearTimeout(talkTimer.current);
    talkTimer.current = window.setTimeout(() => {
      setTalking(-1);
      setHopping(-1);
    }, 2800);
    const hit = placed.find((item) => item.i === c);
    if (hit) onMemberPoke?.(hit.m);
  };

  const popDoodle = (k: number) => {
    if (!interactive) return;
    const f = sim.current.floaters[k];
    if (f && f.pop <= 0) {
      f.pop = 1.4;
      paintDoodles();
      const item = doodleList[k];
      if (item) onDoodlePop?.(item.kind);
    }
  };

  const hatch = 'url(#' + uid + '-hatch)';
  const pct = (v: number, base: number, span: number) =>
    (((v - base) / span) * 100).toFixed(3) + '%';

  const renderCrew = (p: (typeof placed)[number], part: 'body' | 'front') => (
    <g
      key={p.i + part}
      transform={
        'translate(' +
        p.x.toFixed(2) +
        ' ' +
        p.y.toFixed(2) +
        ') scale(' +
        (p.scale * p.flip).toFixed(4) +
        ' ' +
        p.scale.toFixed(4) +
        ')'
      }
    >
      <g
        className={'pch-arrive pch-arrive-' + p.seat}
        style={{ '--d': tl.member(p.i) + 'ms' } as React.CSSProperties}
      >
        <g className={'pch-hopper' + (hopping === p.i ? ' is-hop' : '')}>
          <g
            className={'pch-art' + (p.art.idle ? ' ' + p.art.idle : '')}
            style={{ '--i': p.i } as React.CSSProperties}
          >
            {part === 'body' ? (
              <>
                {p.art.body(hatch)}
                {p.art.eyes.map((eye, e) => (
                  <g
                    key={e}
                    ref={(el) => {
                      (eyeRefs.current[p.i] ||= [])[e] = {
                        ...(eyeRefs.current[p.i]?.[e] || { pupil: null }),
                        blink: el,
                      };
                    }}
                  >
                    {eye.r > 0 && <circle cx={eye.x} cy={eye.y} r={eye.r} />}
                    <g
                      ref={(el) => {
                        (eyeRefs.current[p.i] ||= [])[e] = {
                          ...(eyeRefs.current[p.i]?.[e] || { blink: null }),
                          pupil: el,
                        };
                      }}
                    >
                      <circle className="k" cx={eye.x} cy={eye.y} r={eye.pupil} />
                      <circle
                        className="pch-glint"
                        cx={eye.x + eye.pupil * 0.35}
                        cy={eye.y - eye.pupil * 0.4}
                        r={eye.pupil * 0.32}
                      />
                    </g>
                  </g>
                ))}
              </>
            ) : (
              p.art.front?.()
            )}
          </g>
        </g>
      </g>
    </g>
  );

  return (
    <div
      ref={rootRef}
      className={'pch' + (className ? ' ' + className : '')}
      data-play={play || reduced ? '1' : '0'}
      data-interactive={interactive ? '1' : '0'}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <style>{HERO_CSS}</style>

      <div className="pch-world" ref={worldRef}>
        <div className="pch-stage">
          <svg
            ref={svgRef}
            className="pch-svg"
            viewBox={
              view.x.toFixed(1) +
              ' ' +
              view.y.toFixed(1) +
              ' ' +
              view.w.toFixed(1) +
              ' ' +
              view.h.toFixed(1)
            }
            role="group"
            aria-label={wordmark + ' — interactive HR team illustration'}
          >
            <defs>
              <filter id={uid + '-ink'} x="-8%" y="-8%" width="116%" height="116%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.032"
                  numOctaves="3"
                  seed="3"
                  result="n"
                />
                <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" />
              </filter>
              {[0, 1, 2].map((b) => (
                <filter
                  key={b}
                  id={uid + '-boil' + b}
                  x="-12%"
                  y="-12%"
                  width="124%"
                  height="124%"
                >
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.028"
                    numOctaves="2"
                    seed={b * 7 + 5}
                    result="n"
                  />
                  <feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" />
                </filter>
              ))}
              <pattern
                id={uid + '-hatch'}
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(-38)"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="8"
                  stroke="#374151"
                  strokeWidth="1.4"
                  strokeOpacity="0.2"
                />
              </pattern>
            </defs>

            <g className="pch-ground">
              <path
                className="pch-draw"
                style={{ '--d': tl.ground + 'ms' } as React.CSSProperties}
                pathLength={1}
                d={ground.d}
              />
              <path
                className="pch-tufts pch-fade"
                style={{ '--d': tl.crewStart + 'ms' } as React.CSSProperties}
                d={ground.tufts}
              />
              {ground.pebbles.map((p, i) => (
                <circle
                  key={i}
                  className="pch-pebble pch-fade"
                  style={{ '--d': tl.crewStart + i * 30 + 'ms' } as React.CSSProperties}
                  cx={p.x}
                  cy={p.y}
                  r={p.r}
                />
              ))}
            </g>

            <g ref={(el) => void (crewLayerRefs.current[0] = el)}>
              {placed.filter((p) => p.seat === 'behind').map((p) => renderCrew(p, 'body'))}
            </g>

            {chars.map((c, i) =>
              c === ' ' ? null : (
                <g
                  key={i}
                  className="pch-letter"
                  style={
                    {
                      '--d': tl.letter(i) + 'ms',
                      '--r': ((hash(i * 5.1) - 0.5) * 9).toFixed(1) + 'deg',
                    } as React.CSSProperties
                  }
                >
                  <g className="pch-glyph">
                    <text
                      x={layout.x[i]}
                      y={0}
                      fontSize={FONT_SIZE}
                      fontWeight={900}
                      style={{ fontFamily }}
                      filter={'url(#' + uid + '-ink)'}
                    >
                      {c}
                    </text>
                  </g>
                  <path
                    className="pch-dust"
                    d={
                      'M' +
                      (layout.x[i] - 6) +
                      ' -6 l-15 -6 M' +
                      (layout.x[i] - 4) +
                      ' -16 l-11 -11 M' +
                      (layout.x[i] + layout.w[i] + 6) +
                      ' -6 l15 -6 M' +
                      (layout.x[i] + layout.w[i] + 4) +
                      ' -16 l11 -11'
                    }
                  />
                </g>
              ),
            )}

            <g ref={(el) => void (crewLayerRefs.current[1] = el)}>
              {placed.filter((p) => p.seat === 'behind').map((p) => renderCrew(p, 'front'))}
              {placed.filter((p) => p.seat !== 'behind').map((p) => renderCrew(p, 'body'))}
            </g>

            {interactive &&
              placed.map((p) => {
                const bx = p.flip > 0 ? [p.art.box.l, p.art.box.r] : [-p.art.box.r, -p.art.box.l];
                const top = p.art.box.t;
                const bottom = p.seat === 'behind' ? -30 : p.art.box.b;
                return (
                  <rect
                    key={'hit' + p.i}
                    className="pch-hit"
                    x={p.x + bx[0] * p.scale}
                    y={p.y + top * p.scale}
                    width={(bx[1] - bx[0]) * p.scale}
                    height={(bottom - top) * p.scale}
                    rx={12}
                    role="button"
                    tabIndex={0}
                    data-sound-handled="true"
                    aria-label={
                      (p.m.name || p.m.kind) +
                      (p.m.role ? ' (' + p.m.role + ')' : '') +
                      (p.m.says ? ': ' + p.m.says : '')
                    }
                    onClick={() => poke(p.i)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        poke(p.i);
                      }
                    }}
                  />
                );
              })}
          </svg>

          <div className="pch-bubbles" aria-live="polite">
            {placed.map((p) =>
              talking === p.i && p.m.says ? (
                <div
                  key={p.i}
                  className={
                    'pch-bubble' +
                    (p.x > view.x + view.w * 0.72
                      ? ' is-left'
                      : p.x < view.x + view.w * 0.22
                        ? ' is-right'
                        : '')
                  }
                  style={{
                    left: pct(p.x, view.x, view.w),
                    top: pct(p.y + p.art.box.t * p.scale - 6, view.y, view.h),
                  }}
                >
                  {p.m.name ? <span className="pch-bname">{p.m.name}: </span> : null}
                  {p.m.says}
                </div>
              ) : null,
            )}
          </div>
        </div>

        {doodleList.length > 0 && (
          <div className="pch-doodles" aria-hidden="true">
            {doodleList.map((d, k) => (
              <div
                key={k}
                className="pch-doodle"
                ref={(el) => void (doodleRefs.current[k] = el)}
                data-sound-handled="true"
                style={{
                  width: d.size,
                  height: d.size,
                  marginLeft: -d.size / 2,
                  marginTop: -d.size / 2,
                }}
                onPointerDown={() => popDoodle(k)}
              >
                <span
                  className="pch-doodle-in"
                  style={{ '--d': tl.doodles + k * 60 + 'ms' } as React.CSSProperties}
                >
                  <svg viewBox="-16 -16 32 32" width={d.size} height={d.size}>
                    <HrDoodle kind={d.kind} />
                  </svg>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="pch-hint">
        Click any team member or floating HR doodle to interact
      </p>
    </div>
  );
}

const HERO_CSS =
  ".pch{position:relative;isolation:isolate;width:100%;box-sizing:border-box;--pch-bg:#FFFFFF;--pch-ink:#374151;--pch-accent:#5A6270;--pch-soft:#6B7280;user-select:none;-webkit-user-select:none}" +
  ".pch svg{max-width:none;overflow:visible}" +
  ".pch-world{position:relative;width:100%;padding:clamp(26px,4.5vw,48px) 0 clamp(8px,1.5vw,14px);overflow:visible;background:transparent;border:0;border-radius:0;box-shadow:none}" +
  ".pch-stage{position:relative;z-index:1}" +
  ".pch-svg{display:block;width:100%;height:auto}" +
  ".pch-svg text{fill:var(--pch-ink)}" +
  ".pch-art{fill:var(--pch-bg);stroke:var(--pch-ink);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}" +
  ".pch-art .n{fill:none}.pch-art .k{fill:var(--pch-ink)}.pch-art .a{fill:var(--pch-accent)}" +
  ".pch-art .thin{stroke-width:1.5}.pch-art .thick{stroke-width:3.2}" +
  ".pch-art .pch-glint{fill:var(--pch-bg);stroke:none}" +
  ".pch-art .pch-shadow{fill:var(--pch-ink);stroke:none;opacity:.12}" +
  ".pch-ground path{fill:none;stroke:var(--pch-ink);stroke-width:2.3;stroke-linecap:round}" +
  ".pch-ground .pch-tufts{stroke-width:1.7}" +
  ".pch-pebble{fill:var(--pch-bg);stroke:var(--pch-ink);stroke-width:1.5}" +
  ".pch-dust{fill:none;stroke:var(--pch-ink);stroke-width:2.8;stroke-linecap:round;opacity:0}" +
  ".pch-hit{fill:transparent;stroke:none;cursor:pointer;outline:none}" +
  ".pch-hit:focus-visible{stroke:var(--pch-ink);stroke-width:2.5;stroke-dasharray:6 6}" +
  ".pch-glyph{transform-box:fill-box;transform-origin:50% 100%}" +
  ".pch[data-interactive='1'] .pch-glyph:hover{animation:pch-jiggle .6s cubic-bezier(.3,1.5,.5,1)}" +
  ".pch-art.pch-bob{animation:pch-bob 3.2s ease-in-out infinite}" +
  ".pch-art.pch-sway{transform-box:fill-box;transform-origin:50% 100%;animation:pch-swing 4s ease-in-out infinite}" +
  ".pch-hopper{transform-box:fill-box;transform-origin:50% 100%}" +
  ".pch-hopper.is-hop{animation:pch-hop .62s cubic-bezier(.3,.7,.4,1)}" +
  ".pch-arrive{transform-box:fill-box;transform-origin:50% 100%}" +
  ".pch-bubbles{position:absolute;inset:0;pointer-events:none;z-index:3}" +
  ".pch-bubble{position:absolute;transform:translate(-50%,-100%) rotate(-1.5deg);transform-origin:50% 100%;background:var(--pch-bg);color:var(--pch-ink);border:2px solid var(--pch-ink);border-radius:16px;padding:7px 12px;font-size:12.5px;font-weight:650;line-height:1.25;white-space:nowrap;box-shadow:3px 3px 0 var(--pch-ink);animation:pch-bubble .28s cubic-bezier(.3,1.6,.5,1) both;margin-top:-6px}" +
  ".pch-bname{font-weight:800;color:var(--pch-accent)}" +
  ".pch-bubble::after{content:'';position:absolute;left:50%;bottom:-9px;width:13px;height:13px;background:var(--pch-bg);border-right:2px solid var(--pch-ink);border-bottom:2px solid var(--pch-ink);transform:translateX(-50%) rotate(45deg) skew(8deg,8deg)}" +
  ".pch-bubble.is-left{transform:translate(-86%,-100%) rotate(1.5deg);transform-origin:86% 100%}" +
  ".pch-bubble.is-left::after{left:86%}" +
  ".pch-bubble.is-right{transform:translate(-14%,-100%) rotate(-1.5deg);transform-origin:14% 100%}" +
  ".pch-bubble.is-right::after{left:14%}" +
  ".pch-doodles{position:absolute;inset:0;pointer-events:none;z-index:2;overflow:hidden}" +
  ".pch-doodle{position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;will-change:transform;touch-action:manipulation}" +
  ".pch-doodle-in{display:block;width:100%;height:100%}" +
  ".pch-doodle svg{display:block;width:100%;height:100%;stroke:var(--pch-ink);stroke-width:1.9;stroke-linejoin:round;stroke-linecap:round;filter:drop-shadow(2px 2px 0 color-mix(in oklab,var(--pch-ink) 16%,transparent))}" +
  ".pch-paperfill{fill:var(--pch-bg)}" +
  ".pch-hint{margin:10px 0 0;text-align:center;font-size:12px;color:var(--pch-soft)}" +
  ".pch[data-play='0'] .pch-letter,.pch[data-play='0'] .pch-arrive,.pch[data-play='0'] .pch-fade,.pch[data-play='0'] .pch-doodle-in{opacity:0}" +
  ".pch[data-play='0'] .pch-draw{stroke-dasharray:1;stroke-dashoffset:1}" +
  ".pch-letter{transform-box:fill-box;transform-origin:50% 100%}" +
  ".pch[data-play='1'] .pch-letter{animation:pch-stamp .56s cubic-bezier(.2,.8,.25,1.15) var(--d) both}" +
  ".pch[data-play='1'] .pch-dust{animation:pch-dust .46s ease-out calc(var(--d) + .18s) both}" +
  ".pch[data-play='1'] .pch-draw{stroke-dasharray:1;animation:pch-draw .95s cubic-bezier(.6,0,.3,1) var(--d) both}" +
  ".pch[data-play='1'] .pch-fade{animation:pch-fade .55s ease-out var(--d) both}" +
  ".pch[data-play='1'] .pch-arrive-front{animation:pch-rise-up .68s cubic-bezier(.3,1.5,.5,1) var(--d) both}" +
  ".pch[data-play='1'] .pch-arrive-top{animation:pch-plop .74s cubic-bezier(.3,.9,.4,1) var(--d) both}" +
  ".pch[data-play='1'] .pch-arrive-behind{animation:pch-peek .82s cubic-bezier(.3,1.4,.5,1) var(--d) both}" +
  ".pch[data-play='1'] .pch-doodle-in{animation:pch-fade .55s ease-out var(--d) both}" +
  "@keyframes pch-stamp{0%{opacity:0;transform:translateY(-30%) scale(1.24) rotate(var(--r))}55%{opacity:1;transform:translateY(2%) scale(.95,1.05) rotate(0deg)}75%{transform:translateY(0) scale(1.04,.95)}100%{opacity:1;transform:none}}" +
  "@keyframes pch-dust{0%{opacity:0;stroke-dasharray:0 40}30%{opacity:.85}100%{opacity:0;stroke-dasharray:14 40;stroke-dashoffset:-16}}" +
  "@keyframes pch-draw{to{stroke-dashoffset:0}}" +
  "@keyframes pch-fade{from{opacity:0}to{opacity:1}}" +
  "@keyframes pch-rise-up{0%{opacity:0;transform:translateY(30%) scale(.7,.3)}45%{opacity:1;transform:translateY(-8%) scale(.92,1.12)}70%{transform:translateY(0) scale(1.08,.92)}100%{opacity:1;transform:none}}" +
  "@keyframes pch-plop{0%{opacity:0;transform:translateY(-85%)}50%{opacity:1;transform:translateY(0) scale(1.1,.86)}68%{transform:translateY(-10%) scale(.96,1.04)}84%{transform:translateY(0) scale(1.03,.97)}100%{opacity:1;transform:none}}" +
  "@keyframes pch-peek{0%{opacity:0;transform:translateY(52%)}60%{opacity:1;transform:translateY(-6%)}100%{opacity:1;transform:none}}" +
  "@keyframes pch-jiggle{0%{transform:none}25%{transform:rotate(-4deg) scale(1.03,.97)}50%{transform:rotate(3deg) translateY(-3%)}75%{transform:rotate(-1.5deg)}100%{transform:none}}" +
  "@keyframes pch-hop{0%{transform:none}18%{transform:scale(1.12,.84)}45%{transform:translateY(-28%) scale(.94,1.08)}72%{transform:translateY(0) scale(1.1,.88)}86%{transform:scale(.97,1.03)}100%{transform:none}}" +
  "@keyframes pch-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}" +
  "@keyframes pch-swing{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2.2deg)}}" +
  "@keyframes pch-bubble{from{opacity:0;scale:.6}to{opacity:1;scale:1}}" +
  "@media (max-width:640px){.pch-world{padding:20px 0 8px}.pch-bubble{font-size:11.5px;padding:5px 9px}}" +
  "@media (prefers-reduced-motion:reduce){.pch *,.pch *::before,.pch *::after{animation:none!important;transition:none!important}.pch .pch-letter,.pch .pch-arrive,.pch .pch-fade,.pch .pch-doodle-in{opacity:1!important}.pch .pch-draw{stroke-dashoffset:0!important}.pch .pch-dust{opacity:0!important}}";
