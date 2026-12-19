import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ConfirmModal } from './components/ConfirmModal';
import { AssistantChat } from './components/AssistantChat';
import { GlassModal } from './components/GlassModal';
import { NavIcons, UiIcon, type UiIconName } from './components/Icons';
import { NimbusNav } from './components/NimbusNav';
import { Avatar, GlassCard, RowPair, StatusBadge } from './components/UiPrimitives';
import { DEPARTMENTS, DEPT_FILTERS, VIEW_TITLES } from './constants/hr';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import {
  bulkApprovalDecisionApi,
  bulkDeleteEmployeesApi,
  bulkDeleteLeavesApi,
  bulkDeletePayrollApi,
  bulkDeleteTravelApi,
  bulkUpdateEmployeesStatusApi,
  bulkUpdateLeavesStatusApi,
  bulkUpdatePayrollStatusApi,
  bulkUpdateTravelStatusApi,
  clearReadNotificationsApi,
  createEmployeeApi,
  createLeaveRequestApi,
  createTravelRequestApi,
  deleteEmployeeApi,
  deleteLeaveRequestApi,
  deletePasskey,
  deletePayrollEntryApi,
  deleteTravelRequestApi,
  fetchHrBootstrap,
  fetchSession,
  importEmployeesApi,
  isPasskeySupported,
  listPasskeys,
  logoutSession,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  recordAttendanceApi,
  registerPasskey,
  runPayrollApi,
  savePreferencesApi,
  sendNotificationEmail,
  submitApprovalDecisionApi,
  updateEmployeeApi,
  updatePayrollEntryApi,
  updateProfileApi,
  updateTravelRequestApi,
  type PasskeyItem,
  type SessionUser,
} from './services/api';
import type {
  ApprovalItem,
  AuditLogItem,
  Department,
  DeptFilter,
  Employee,
  EmployeeStatus,
  HrBootstrapPayload,
  HrMetrics,
  LeaveRequest,
  NavItem,
  NavTone,
  NotificationItem,
  PayrollEntry,
  PayrollStatus,
  TravelRequest,
} from './types/hr';
import {
  playDropSound,
  playNoticeSound,
  playRejectSound,
  playRippleSound,
  playSuccessSound,
  playSwitchSound,
} from './utils/sound';

interface EmployeeFormState {
  name: string;
  email: string;
  role: string;
  dept: Department;
  location: string;
  salaryGross: string;
  hireDate: string;
}

interface LeaveFormState {
  name: string;
  type: 'Annual' | 'Sick' | 'Casual';
  dates: string;
  days: string;
  reason: string;
}

interface TravelFormState {
  title: string;
  who: string;
  route: string;
  dates: string;
  costDollars: string;
  notes: string;
}

interface ProfileFormState {
  name: string;
  role: string;
  location: string;
}

type StatusFilter = 'All' | 'Pending' | 'Approved' | 'Rejected';
type EmployeeStatusFilter = 'All' | EmployeeStatus;
type PayrollStatusFilter = 'All' | PayrollStatus;
type AuditCategoryFilter = 'All' | 'Auth' | 'Directory' | 'Requests' | 'Payroll';
type NotifFilter = 'All' | 'Unread';

const ROUTE_PATHS = ['/', '/employees', '/leave', '/payroll', '/travel', '/profile'] as const;

const DEFAULT_PERIOD = new Date().toISOString().slice(0, 7);

const EMPTY_METRICS: HrMetrics = {
  totalHeadcount: 0,
  activeHeadcount: 0,
  presentRate: '0%',
  pendingCount: 0,
  payrollPeriod: DEFAULT_PERIOD,
  payrollPeriodLabel: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
  availablePayrollPeriods: [DEFAULT_PERIOD],
  payrollTotalCents: 0,
  payrollFormatted: '$0',
  attendanceSeries: [],
  departmentSeries: [],
  payrollTrendSeries: [],
  celebrations: [],
  leaveBalances: { annual: 18, sick: 7, casual: 5 },
};

function getTabFromPath(pathname: string): number {
  if (pathname === '/' || pathname === '/dashboard') return 0;
  const idx = ROUTE_PATHS.findIndex((p) => p !== '/' && pathname.startsWith(p));
  return idx >= 0 ? idx : 0;
}

function splitCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseEmployeeCsv(text: string): Array<{
  name: string;
  email: string;
  role: string;
  dept: string;
  location: string;
  salaryGross?: number;
  hireDate?: string;
}> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const idx = (key: string) => headers.findIndex((h) => h === key || h.includes(key));

  const nameIdx = idx('name');
  const emailIdx = idx('email');
  const roleIdx = idx('role');
  const deptIdx = idx('dept');
  const locIdx = idx('location');
  const salIdx = idx('salary');
  const hireIdx = idx('hire');

  return lines
    .slice(1)
    .map((line) => {
      const cols = splitCsvRow(line);
      const name = nameIdx >= 0 ? cols[nameIdx] ?? '' : cols[0] ?? '';
      const email = emailIdx >= 0 ? cols[emailIdx] ?? '' : cols[1] ?? '';
      const role = roleIdx >= 0 ? cols[roleIdx] ?? '' : cols[2] ?? '';
      const dept = deptIdx >= 0 ? cols[deptIdx] ?? 'Engineering' : cols[3] ?? 'Engineering';
      const location = locIdx >= 0 ? cols[locIdx] ?? 'Remote' : cols[4] ?? 'Remote';
      const salaryGross = salIdx >= 0 ? Number(cols[salIdx]) || 7500 : 7500;
      const hireDate = hireIdx >= 0 ? cols[hireIdx] : undefined;
      return { name, email, role, dept, location, salaryGross, hireDate };
    })
    .filter((row) => row.name && row.email && row.role);
}

function parseDollarsFromCost(cost: string): string {
  const cleaned = cost.replace(/[^0-9.]/g, '');
  return cleaned || '0';
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const isLoginRoute = location.pathname === '/login';
  const tab = getTabFromPath(location.pathname);

  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [workspaceLoading, setWorkspaceLoading] = useState<boolean>(false);
  const [workspaceError, setWorkspaceError] = useState<string>('');
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const isLandingRoute =
    location.pathname === '/landing' || (!sessionUser && location.pathname === '/');

  const [tone, setTone] = useState<NavTone>('light');
  const [compact, setCompact] = useState<boolean>(false);
  const [sound, setSound] = useState<boolean>(true);
  const [emailAlerts, setEmailAlerts] = useState<boolean>(true);
  const [savingPrefKey, setSavingPrefKey] = useState<string | null>(null);

  const [search, setSearch] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<DeptFilter>('All');
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState<EmployeeStatusFilter>('All');
  const [approvalFilter, setApprovalFilter] = useState<StatusFilter>('Pending');
  const [leaveFilter, setLeaveFilter] = useState<StatusFilter>('All');
  const [payrollFilter, setPayrollFilter] = useState<PayrollStatusFilter>('All');
  const [travelFilter, setTravelFilter] = useState<StatusFilter>('All');
  const [auditFilter, setAuditFilter] = useState<AuditCategoryFilter>('All');
  const [notifFilter, setNotifFilter] = useState<NotifFilter>('All');
  const [selectedPeriod, setSelectedPeriod] = useState<string>(DEFAULT_PERIOD);

  const [showAddEmployee, setShowAddEmployee] = useState<boolean>(false);
  const [showRequestLeave, setShowRequestLeave] = useState<boolean>(false);
  const [showRequestTravel, setShowRequestTravel] = useState<boolean>(false);

  const [saving, setSaving] = useState<boolean>(false);
  const [importingCsv, setImportingCsv] = useState<boolean>(false);
  const [submittingLeave, setSubmittingLeave] = useState<boolean>(false);
  const [submittingTravel, setSubmittingTravel] = useState<boolean>(false);
  const [processingIds, setProcessingIds] = useState<Record<string, boolean>>({});
  const [runningPayroll, setRunningPayroll] = useState<boolean>(false);
  const [switchingPeriod, setSwitchingPeriod] = useState<boolean>(false);
  const [recordingAttendance, setRecordingAttendance] = useState<boolean>(false);
  const [sendingTestMail, setSendingTestMail] = useState<boolean>(false);
  const [notifActionLoading, setNotifActionLoading] = useState<boolean>(false);
  const [togglingEmployeeStatus, setTogglingEmployeeStatus] = useState<boolean>(false);
  const [savingEmployeeEdit, setSavingEmployeeEdit] = useState<boolean>(false);
  const [savingTravelEdit, setSavingTravelEdit] = useState<boolean>(false);
  const [togglingPayslipStatus, setTogglingPayslipStatus] = useState<boolean>(false);
  const [savingProfile, setSavingProfile] = useState<boolean>(false);

  const [employeeFormError, setEmployeeFormError] = useState<string>('');
  const [employeeEditError, setEmployeeEditError] = useState<string>('');
  const [leaveFormError, setLeaveFormError] = useState<string>('');
  const [travelFormError, setTravelFormError] = useState<string>('');
  const [travelEditError, setTravelEditError] = useState<string>('');
  const [profileFormError, setProfileFormError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);

  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [passkeysLoading, setPasskeysLoading] = useState<boolean>(false);
  const [passkeyModalOpen, setPasskeyModalOpen] = useState<boolean>(false);
  const [passkeyLabel, setPasskeyLabel] = useState<string>('Work Device');
  const [passkeyError, setPasskeyError] = useState<string>('');
  const [registeringPasskey, setRegisteringPasskey] = useState<boolean>(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'primary' | 'danger';
    gifSrc?: string;
    requireConfirmationText?: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState<boolean>(false);
  const [confirmError, setConfirmError] = useState<string>('');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [payrollRows, setPayrollRows] = useState<PayrollEntry[]>([]);
  const [travelRequests, setTravelRequests] = useState<TravelRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [metrics, setMetrics] = useState<HrMetrics>(EMPTY_METRICS);

  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<boolean>(false);
  const [employeeEditForm, setEmployeeEditForm] = useState<EmployeeFormState>({
    name: '',
    email: '',
    role: '',
    dept: 'Engineering',
    location: '',
    salaryGross: '7500',
    hireDate: DEFAULT_PERIOD + '-01',
  });

  const [selectedLeave, setSelectedLeave] = useState<LeaveRequest | null>(null);
  const [selectedTravel, setSelectedTravel] = useState<TravelRequest | null>(null);
  const [editingTravel, setEditingTravel] = useState<boolean>(false);
  const [travelEditForm, setTravelEditForm] = useState<TravelFormState>({
    title: '',
    who: '',
    route: '',
    dates: '',
    costDollars: '0',
    notes: '',
  });
  const [selectedPayslip, setSelectedPayslip] = useState<PayrollEntry | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [profileForm, setProfileForm] = useState<ProfileFormState>({
    name: '',
    role: '',
    location: '',
  });

  // Bulk Selection States across Tabs
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<string[]>([]);
  const [selectedLeaveIds, setSelectedLeaveIds] = useState<string[]>([]);
  const [selectedPayrollIds, setSelectedPayrollIds] = useState<string[]>([]);
  const [selectedTravelIds, setSelectedTravelIds] = useState<string[]>([]);

  const [bulkProcessing, setBulkProcessing] = useState<string | null>(null);
  const [bulkApprovalProcessing, setBulkApprovalProcessing] = useState<string | null>(null);
  const [bulkLeaveProcessing, setBulkLeaveProcessing] = useState<string | null>(null);
  const [bulkPayrollProcessing, setBulkPayrollProcessing] = useState<string | null>(null);
  const [bulkTravelProcessing, setBulkTravelProcessing] = useState<string | null>(null);

  const [employeeForm, setEmployeeForm] = useState<EmployeeFormState>({
    name: '',
    email: '',
    role: '',
    dept: 'Engineering',
    location: '',
    salaryGross: '7500',
    hireDate: new Date().toISOString().slice(0, 10),
  });
  const [leaveForm, setLeaveForm] = useState<LeaveFormState>({
    name: '',
    type: 'Annual',
    dates: '',
    days: '1 day',
    reason: '',
  });
  const [travelForm, setTravelForm] = useState<TravelFormState>({
    title: '',
    who: '',
    route: '',
    dates: '',
    costDollars: '',
    notes: '',
  });

  const soundRef = useRef<boolean>(sound);
  soundRef.current = sound;
  const bellWrapRef = useRef<HTMLDivElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const selectAllEmployeesRef = useRef<HTMLInputElement | null>(null);
  const selectAllApprovalsRef = useRef<HTMLInputElement | null>(null);
  const selectAllLeavesRef = useRef<HTMLInputElement | null>(null);
  const selectAllPayrollRef = useRef<HTMLInputElement | null>(null);

  const applyBootstrap = useCallback((payload: HrBootstrapPayload) => {
    setWorkspaceError('');
    setEmployees(payload.employees);
    setApprovals(payload.approvals);
    setLeaves(payload.leaves);
    setPayrollRows(payload.payrollRows);
    setTravelRequests(payload.travelRequests);
    setNotifications(payload.notifications);
    setAuditLogs(payload.auditLogs);
    setMetrics(payload.metrics);
    setSelectedPeriod(payload.metrics.payrollPeriod);
    setTone(payload.preferences.tone);
    setCompact(payload.preferences.compact);
    setSound(payload.preferences.sound);
    setEmailAlerts(payload.preferences.emailAlerts);

    const empIdSet = new Set(payload.employees.map((e) => e.id));
    const appIdSet = new Set(payload.approvals.map((a) => a.id));
    const leaveIdSet = new Set(payload.leaves.map((l) => l.id));
    const payIdSet = new Set(payload.payrollRows.map((p) => p.id));
    const travelIdSet = new Set(payload.travelRequests.map((t) => t.id));

    setSelectedEmployeeIds((prev) => prev.filter((id) => empIdSet.has(id)));
    setSelectedApprovalIds((prev) => prev.filter((id) => appIdSet.has(id)));
    setSelectedLeaveIds((prev) => prev.filter((id) => leaveIdSet.has(id)));
    setSelectedPayrollIds((prev) => prev.filter((id) => payIdSet.has(id)));
    setSelectedTravelIds((prev) => prev.filter((id) => travelIdSet.has(id)));

    setSelectedEmployee((prev) =>
      prev ? (payload.employees.find((e) => e.id === prev.id) ?? null) : null,
    );
    setSelectedLeave((prev) =>
      prev ? (payload.leaves.find((l) => l.id === prev.id) ?? null) : null,
    );
    setSelectedTravel((prev) =>
      prev ? (payload.travelRequests.find((t) => t.id === prev.id) ?? null) : null,
    );
    setSelectedPayslip((prev) =>
      prev ? (payload.payrollRows.find((p) => p.id === prev.id) ?? null) : null,
    );
  }, []);

  const refreshWorkspace = useCallback(
    async (period?: string) => {
      setWorkspaceLoading(true);
      setWorkspaceError('');
      try {
        const payload = await fetchHrBootstrap(period);
        applyBootstrap(payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load workspace data.';
        setWorkspaceError(msg);
        setNotice(msg);
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [applyBootstrap],
  );

  // Verify active session on mount
  useEffect(() => {
    fetchSession()
      .then(({ user }) => {
        setSessionUser(user ?? null);
        const safeName = user?.name ?? '';
        if (safeName) {
          setLeaveForm((prev) => ({ ...prev, name: prev?.name || safeName }));
          setTravelForm((prev) => ({ ...prev, who: prev?.who || safeName }));
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecking(false));
  }, []);

  // Load persisted workspace & passkeys when authenticated
  useEffect(() => {
    if (!sessionUser) {
      setEmployees([]);
      setApprovals([]);
      setLeaves([]);
      setPayrollRows([]);
      setTravelRequests([]);
      setNotifications([]);
      setAuditLogs([]);
      setMetrics(EMPTY_METRICS);
      setPasskeys([]);
      setWorkspaceError('');
      return;
    }

    void refreshWorkspace();

    setPasskeysLoading(true);
    listPasskeys()
      .then((list) => setPasskeys(list))
      .catch((err) => {
        setNotice(err instanceof Error ? err.message : 'Unable to load registered passkeys.');
      })
      .finally(() => setPasskeysLoading(false));
  }, [sessionUser, refreshWorkspace]);

  // Auto-dismiss status toast cleanly
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Close notifications popover on outside click / Escape
  useEffect(() => {
    if (!notificationsOpen) return;
    const onPointer = (ev: MouseEvent) => {
      if (bellWrapRef.current && !bellWrapRef.current.contains(ev.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setNotificationsOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [notificationsOpen]);

  // Lightweight GPU water-ripple + sound handler on interactive controls
  useEffect(() => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const handlePointerDown = (ev: PointerEvent) => {
      const target = ev.target as Element | null;
      if (!target) return;
      const el = target.closest(
        "button,a,[role='switch'],.chip,tr,.avatar-glass",
      ) as HTMLElement | null;
      if (!el || el.closest('.dcf')) return;

      if (!el.closest('.nimbus-nav') && !el.closest('[data-sound-handled="true"]')) {
        playRippleSound(soundRef.current);
      }

      if (reduceMotion) return;

      if (el.tagName !== 'TR') {
        const rect = el.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 1.5;
        const ripple = document.createElement('span');
        ripple.className = 'water-ripple';
        ripple.style.width = ripple.style.height = `${size}px`;
        ripple.style.left = `${ev.clientX - rect.left}px`;
        ripple.style.top = `${ev.clientY - rect.top}px`;
        el.appendChild(ripple);
        window.setTimeout(() => ripple.remove(), 560);

        if (el.matches("button,a,[role='switch'],.chip,.avatar-glass")) {
          el.classList.remove('water-press');
          requestAnimationFrame(() => el.classList.add('water-press'));
          window.setTimeout(() => el.classList.remove('water-press'), 400);
        }
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const navItems: NavItem[] = [
    { label: 'Dashboard', icon: NavIcons.home, fx: 'glow' },
    { label: 'Employees', icon: NavIcons.users, fx: 'wave' },
    { label: 'Leave', icon: NavIcons.drop, fx: 'drop' },
    { label: 'Payroll', icon: NavIcons.globe, fx: 'spin' },
    { label: 'Travel', icon: NavIcons.plane, fx: 'plane' },
    { label: 'Profile', icon: NavIcons.user, fx: 'spin' },
  ];

  const query = search.trim().toLowerCase();
  const matchesQuery = (text: string) => !query || text.toLowerCase().includes(query);

  const unreadNotifCount = notifications.filter((n) => n.unread).length;
  const visibleNotifications =
    notifFilter === 'Unread' ? notifications.filter((n) => n.unread) : notifications;

  // Filtered lists
  const filteredEmployees = employees.filter(
    (emp) =>
      (deptFilter === 'All' || emp.dept === deptFilter) &&
      (employeeStatusFilter === 'All' || emp.status === employeeStatusFilter) &&
      matchesQuery(`${emp.name} ${emp.role} ${emp.dept} ${emp.location} ${emp.email}`),
  );

  const filteredApprovals = approvals.filter(
    (item) =>
      (approvalFilter === 'All' || item.status === approvalFilter) &&
      matchesQuery(`${item.name} ${item.type} ${item.dates}`),
  );

  const filteredLeaves = leaves.filter(
    (req) =>
      (leaveFilter === 'All' || req.status === leaveFilter) &&
      matchesQuery(`${req.name} ${req.type} ${req.dates} ${req.reason ?? ''}`),
  );

  const filteredPayroll = payrollRows.filter(
    (row) =>
      (payrollFilter === 'All' || row.status === payrollFilter) &&
      matchesQuery(`${row.name} ${row.dept} ${row.status}`),
  );

  const filteredTravel = travelRequests.filter(
    (trip) =>
      (travelFilter === 'All' || trip.status === travelFilter) &&
      matchesQuery(`${trip.title} ${trip.who} ${trip.dates} ${trip.route ?? ''}`),
  );

  const filteredAuditLogs = auditLogs.filter((entry) => {
    if (auditFilter === 'All') return matchesQuery(`${entry.summary} ${entry.actorName}`);
    if (auditFilter === 'Auth') {
      return entry.action.startsWith('auth.') || entry.action.startsWith('passkey.') || entry.action.startsWith('profile.');
    }
    if (auditFilter === 'Directory') return entry.action.startsWith('employee.') || entry.action.startsWith('attendance.');
    if (auditFilter === 'Requests') {
      return entry.action.startsWith('leave.') || entry.action.startsWith('travel.') || entry.action.startsWith('approval.');
    }
    if (auditFilter === 'Payroll') return entry.action.startsWith('payroll.');
    return true;
  });

  // Selection derivation
  const selectedEmpSet = new Set(selectedEmployeeIds);
  const visibleEmpIds = filteredEmployees.map((e) => e.id);
  const allVisibleEmployeesSelected =
    visibleEmpIds.length > 0 && visibleEmpIds.every((id) => selectedEmpSet.has(id));
  const someVisibleEmployeesSelected =
    visibleEmpIds.some((id) => selectedEmpSet.has(id)) && !allVisibleEmployeesSelected;

  const selectedApprovalSet = new Set(selectedApprovalIds);
  const visibleApprovalIds = filteredApprovals.map((a) => a.id);
  const allVisibleApprovalsSelected =
    visibleApprovalIds.length > 0 && visibleApprovalIds.every((id) => selectedApprovalSet.has(id));
  const someVisibleApprovalsSelected =
    visibleApprovalIds.some((id) => selectedApprovalSet.has(id)) && !allVisibleApprovalsSelected;

  const selectedLeaveSet = new Set(selectedLeaveIds);
  const visibleLeaveIds = filteredLeaves.map((l) => l.id);
  const allVisibleLeavesSelected =
    visibleLeaveIds.length > 0 && visibleLeaveIds.every((id) => selectedLeaveSet.has(id));
  const someVisibleLeavesSelected =
    visibleLeaveIds.some((id) => selectedLeaveSet.has(id)) && !allVisibleLeavesSelected;

  const selectedPayrollSet = new Set(selectedPayrollIds);
  const visiblePayrollIds = filteredPayroll.map((p) => p.id);
  const allVisiblePayrollSelected =
    visiblePayrollIds.length > 0 && visiblePayrollIds.every((id) => selectedPayrollSet.has(id));
  const someVisiblePayrollSelected =
    visiblePayrollIds.some((id) => selectedPayrollSet.has(id)) && !allVisiblePayrollSelected;

  const selectedTravelSet = new Set(selectedTravelIds);
  const visibleTravelIds = filteredTravel.map((t) => t.id);
  const allVisibleTravelSelected =
    visibleTravelIds.length > 0 && visibleTravelIds.every((id) => selectedTravelSet.has(id));

  useEffect(() => {
    if (selectAllEmployeesRef.current) {
      selectAllEmployeesRef.current.indeterminate = someVisibleEmployeesSelected;
    }
  }, [someVisibleEmployeesSelected]);

  useEffect(() => {
    if (selectAllApprovalsRef.current) {
      selectAllApprovalsRef.current.indeterminate = someVisibleApprovalsSelected;
    }
  }, [someVisibleApprovalsSelected]);

  useEffect(() => {
    if (selectAllLeavesRef.current) {
      selectAllLeavesRef.current.indeterminate = someVisibleLeavesSelected;
    }
  }, [someVisibleLeavesSelected]);

  useEffect(() => {
    if (selectAllPayrollRef.current) {
      selectAllPayrollRef.current.indeterminate = someVisiblePayrollSelected;
    }
  }, [someVisiblePayrollSelected]);

  // Clear per-tab selection when switching routes
  useEffect(() => {
    if (tab !== 0 && selectedApprovalIds.length) setSelectedApprovalIds([]);
    if (tab !== 1 && selectedEmployeeIds.length) setSelectedEmployeeIds([]);
    if (tab !== 2 && selectedLeaveIds.length) setSelectedLeaveIds([]);
    if (tab !== 3 && selectedPayrollIds.length) setSelectedPayrollIds([]);
    if (tab !== 4 && selectedTravelIds.length) setSelectedTravelIds([]);
  }, [
    tab,
    selectedApprovalIds.length,
    selectedEmployeeIds.length,
    selectedLeaveIds.length,
    selectedPayrollIds.length,
    selectedTravelIds.length,
  ]);

  function goToTab(idx: number) {
    const targetPath = ROUTE_PATHS[idx] ?? '/';
    if (location.pathname !== targetPath) {
      navigate(targetPath);
    }
  }

  function openConfirm(config: {
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'primary' | 'danger';
    gifSrc?: string;
    requireConfirmationText?: string;
    onConfirm: () => void | Promise<void>;
  }) {
    setConfirmError('');
    setConfirmState(config);
  }

  function toggleSelection(
    id: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>,
  ) {
    setter((prev) => {
      const nextSelected = !prev.includes(id);
      playSwitchSound(sound, nextSelected);
      return nextSelected ? [...prev, id] : prev.filter((item) => item !== id);
    });
  }

  function toggleSelectAll(
    visibleIds: string[],
    allSelected: boolean,
    setter: React.Dispatch<React.SetStateAction<string[]>>,
  ) {
    if (!visibleIds.length) return;
    if (allSelected) {
      const visibleSet = new Set(visibleIds);
      playSwitchSound(sound, false);
      setter((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      playSwitchSound(sound, true);
      setter((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  // ===== Approvals & Decisions =====

  function requestRejectDecision(id: string, name: string, label = 'request') {
    playNoticeSound(sound);
    openConfirm({
      title: `Reject ${label}`,
      message: `Confirm rejecting ${name}'s ${label}?`,
      confirmLabel: `Reject ${label}`,
      tone: 'danger',
      onConfirm: async () => {
        await syncDecisionById(id, name, 'Rejected');
      },
    });
  }

  async function syncDecisionById(
    id: string,
    name: string,
    decision: 'Pending' | 'Approved' | 'Rejected',
  ) {
    if (processingIds[id]) return;
    setProcessingIds((prev) => ({ ...prev, [id]: true }));
    try {
      const payload = await submitApprovalDecisionApi(id, decision);
      applyBootstrap(payload);
      if (decision === 'Approved') {
        playSuccessSound(sound);
      } else if (decision === 'Rejected') {
        playRejectSound(sound);
      } else {
        playNoticeSound(sound);
      }
      setNotice(`${name} marked ${decision.toLowerCase()}.`);
    } catch (err) {
      playRejectSound(sound);
      const msg = err instanceof Error ? err.message : 'Unable to update request.';
      setNotice(msg);
      throw err;
    } finally {
      setProcessingIds((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
  }

  async function handleBulkApprovalDecision(decision: 'Pending' | 'Approved' | 'Rejected') {
    if (!selectedApprovalIds.length || bulkApprovalProcessing) return;
    const ids = [...selectedApprovalIds];

    if (decision === 'Rejected') {
      playNoticeSound(sound);
      openConfirm({
        title: `Reject ${ids.length} request${ids.length === 1 ? '' : 's'}`,
        message: `Confirm rejecting ${ids.length} selected pending or historical request${ids.length === 1 ? '' : 's'}?`,
        confirmLabel: `Reject ${ids.length}`,
        tone: 'danger',
        onConfirm: async () => {
          setBulkApprovalProcessing('Rejected');
          try {
            const payload = await bulkApprovalDecisionApi(ids, 'Rejected');
            applyBootstrap(payload);
            setSelectedApprovalIds([]);
            playRejectSound(sound);
            setNotice(`Marked ${payload.updatedCount} request${payload.updatedCount === 1 ? '' : 's'} as Rejected.`);
          } finally {
            setBulkApprovalProcessing(null);
          }
        },
      });
      return;
    }

    setBulkApprovalProcessing(decision);
    try {
      const payload = await bulkApprovalDecisionApi(ids, decision);
      applyBootstrap(payload);
      setSelectedApprovalIds([]);
      playSuccessSound(sound);
      setNotice(`Marked ${payload.updatedCount} request${payload.updatedCount === 1 ? '' : 's'} as ${decision}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update selected requests.');
    } finally {
      setBulkApprovalProcessing(null);
    }
  }

  // ===== Employees CRUD & Bulk =====

  async function handleAddEmployee(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const trimmedName = employeeForm.name.trim();
    const trimmedRole = employeeForm.role.trim();
    const trimmedEmail = employeeForm.email.trim().toLowerCase();
    if (!trimmedName || !trimmedRole || !trimmedEmail) {
      playRejectSound(sound);
      setEmployeeFormError('Enter full name, work email, and role.');
      return;
    }

    setEmployeeFormError('');
    setSaving(true);
    try {
      const payload = await createEmployeeApi({
        name: trimmedName,
        email: trimmedEmail,
        role: trimmedRole,
        dept: employeeForm.dept,
        location: employeeForm.location.trim() || 'Remote',
        salaryGross: Number(employeeForm.salaryGross) || 7500,
        hireDate: employeeForm.hireDate || new Date().toISOString().slice(0, 10),
      });
      applyBootstrap(payload);
      playSuccessSound(sound);
      setNotice(`${trimmedName} added to directory.`);
      setEmployeeForm({
        name: '',
        email: '',
        role: '',
        dept: 'Engineering',
        location: '',
        salaryGross: '7500',
        hireDate: new Date().toISOString().slice(0, 10),
      });
      setShowAddEmployee(false);
    } catch (err) {
      playRejectSound(sound);
      setEmployeeFormError(err instanceof Error ? err.message : 'Unable to save employee.');
    } finally {
      setSaving(false);
    }
  }

  function startEditEmployee(emp: Employee) {
    playNoticeSound(sound);
    setEmployeeEditError('');
    setEmployeeEditForm({
      name: emp.name,
      email: emp.email,
      role: emp.role,
      dept: emp.dept,
      location: emp.location,
      salaryGross: String(emp.salaryGross),
      hireDate: emp.hireDate,
    });
    setEditingEmployee(true);
  }

  async function handleSaveEmployeeEdit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!selectedEmployee || savingEmployeeEdit) return;
    const name = employeeEditForm.name.trim();
    const email = employeeEditForm.email.trim().toLowerCase();
    const role = employeeEditForm.role.trim();
    if (!name || !email || !role) {
      playRejectSound(sound);
      setEmployeeEditError('Name, email, and role are required.');
      return;
    }
    setEmployeeEditError('');
    setSavingEmployeeEdit(true);
    try {
      const payload = await updateEmployeeApi(selectedEmployee.id, {
        name,
        email,
        role,
        dept: employeeEditForm.dept,
        location: employeeEditForm.location.trim() || 'Remote',
        salaryGross: Math.max(0, Number(employeeEditForm.salaryGross) || 0),
        hireDate: employeeEditForm.hireDate || selectedEmployee.hireDate,
      });
      applyBootstrap(payload);
      setEditingEmployee(false);
      playSuccessSound(sound);
      setNotice(`${name} updated.`);
    } catch (err) {
      playRejectSound(sound);
      setEmployeeEditError(err instanceof Error ? err.message : 'Unable to save employee updates.');
    } finally {
      setSavingEmployeeEdit(false);
    }
  }

  async function handleCsvFileSelected(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;

    setImportingCsv(true);
    try {
      const text = await file.text();
      const rows = parseEmployeeCsv(text);
      if (!rows.length) {
        playRejectSound(sound);
        setNotice('CSV must include headers (name, email, role, dept, location).');
        return;
      }
      const res = await importEmployeesApi(rows);
      applyBootstrap(res);
      playSuccessSound(sound);
      setNotice(`Imported ${res.imported} employee record${res.imported === 1 ? '' : 's'}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImportingCsv(false);
    }
  }

  function exportEmployeesListCsv(list: Employee[], label = 'directory') {
    if (!list.length) {
      playNoticeSound(sound);
      setNotice('Add employees before exporting CSV.');
      return;
    }
    const header = 'name,email,role,dept,location,status,salaryGross,hireDate';
    const body = list
      .map((e) =>
        [e.name, e.email, e.role, e.dept, e.location, e.status, e.salaryGross, e.hireDate]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bolek-hris-${label}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    playSuccessSound(sound);
    setNotice(`Exported ${list.length} employee${list.length === 1 ? '' : 's'} to CSV.`);
  }

  async function handleToggleEmployeeStatus(emp: Employee) {
    if (togglingEmployeeStatus) return;
    const nextStatus: EmployeeStatus = emp.status === 'Active' ? 'On Leave' : 'Active';
    setTogglingEmployeeStatus(true);
    try {
      const payload = await updateEmployeeApi(emp.id, { status: nextStatus });
      applyBootstrap(payload);
      playSwitchSound(sound, nextStatus === 'Active');
      setNotice(`${emp.name} status updated to ${nextStatus}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update employee status.');
    } finally {
      setTogglingEmployeeStatus(false);
    }
  }

  function handleRemoveEmployee(emp: Employee) {
    playNoticeSound(sound);
    openConfirm({
      title: 'Delete employee',
      message: `Permanently remove ${emp.name} from the directory? This action cannot be undone.`,
      confirmLabel: 'Delete Employee',
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        const payload = await deleteEmployeeApi(emp.id);
        applyBootstrap(payload);
        setSelectedEmployee(null);
        setEditingEmployee(false);
        playRejectSound(sound);
        setNotice(`${emp.name} removed from directory.`);
      },
    });
  }

  async function handleBulkEmployeeStatus(status: EmployeeStatus) {
    if (!selectedEmployeeIds.length || bulkProcessing) return;
    setBulkProcessing(status === 'Active' ? 'active' : 'on-leave');
    try {
      const payload = await bulkUpdateEmployeesStatusApi(selectedEmployeeIds, status);
      applyBootstrap(payload);
      setSelectedEmployeeIds([]);
      playSuccessSound(sound);
      setNotice(
        `Marked ${payload.updatedCount} employee${payload.updatedCount === 1 ? '' : 's'} as ${status}.`,
      );
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update selected employees.');
    } finally {
      setBulkProcessing(null);
    }
  }

  function handleBulkDeleteEmployees() {
    const count = selectedEmployeeIds.length;
    if (!count || bulkProcessing) return;
    const targetIds = [...selectedEmployeeIds];
    playNoticeSound(sound);
    openConfirm({
      title: `Delete ${count} employee${count === 1 ? '' : 's'}`,
      message: `Permanently delete ${count} selected employee${count === 1 ? '' : 's'} from the directory? This action cannot be undone.`,
      confirmLabel: `Delete ${count}`,
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        setBulkProcessing('delete');
        try {
          const payload = await bulkDeleteEmployeesApi(targetIds);
          applyBootstrap(payload);
          setSelectedEmployeeIds([]);
          playRejectSound(sound);
          setNotice(
            `Removed ${payload.deletedCount} employee${payload.deletedCount === 1 ? '' : 's'} from directory.`,
          );
        } finally {
          setBulkProcessing(null);
        }
      },
    });
  }

  // ===== Leave Requests CRUD & Bulk =====

  async function handleRequestLeave(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!leaveForm.name.trim() || !leaveForm.dates.trim()) {
      playRejectSound(sound);
      setLeaveFormError('Provide both employee name and leave dates.');
      return;
    }

    setLeaveFormError('');
    setSubmittingLeave(true);
    try {
      const payload = await createLeaveRequestApi({
        name: leaveForm.name.trim(),
        type: leaveForm.type,
        dates: leaveForm.dates.trim(),
        days: leaveForm.days.trim() || '1 day',
        reason: leaveForm.reason.trim(),
      });
      applyBootstrap(payload);
      playSuccessSound(sound);
      setNotice(`Leave request submitted for ${leaveForm.name.trim()}.`);
      setLeaveForm({
        name: sessionUser?.name ?? '',
        type: 'Annual',
        dates: '',
        days: '1 day',
        reason: '',
      });
      setShowRequestLeave(false);
    } catch (err) {
      playRejectSound(sound);
      setLeaveFormError(err instanceof Error ? err.message : 'Unable to submit leave request.');
    } finally {
      setSubmittingLeave(false);
    }
  }

  function handleDeleteLeave(req: LeaveRequest) {
    playNoticeSound(sound);
    openConfirm({
      title: 'Delete leave request',
      message: `Delete ${req.name}'s ${req.type} leave request (${req.dates})? This cannot be undone.`,
      confirmLabel: 'Delete Leave',
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        const payload = await deleteLeaveRequestApi(req.id);
        applyBootstrap(payload);
        setSelectedLeave(null);
        playRejectSound(sound);
        setNotice(`Deleted leave request for ${req.name}.`);
      },
    });
  }

  async function handleBulkLeaveStatus(status: 'Pending' | 'Approved' | 'Rejected') {
    if (!selectedLeaveIds.length || bulkLeaveProcessing) return;
    const ids = [...selectedLeaveIds];
    if (status === 'Rejected') {
      playNoticeSound(sound);
      openConfirm({
        title: `Reject ${ids.length} leave request${ids.length === 1 ? '' : 's'}`,
        message: `Confirm marking ${ids.length} selected leave request${ids.length === 1 ? '' : 's'} as Rejected?`,
        confirmLabel: `Reject ${ids.length}`,
        tone: 'danger',
        onConfirm: async () => {
          setBulkLeaveProcessing('Rejected');
          try {
            const payload = await bulkUpdateLeavesStatusApi(ids, 'Rejected');
            applyBootstrap(payload);
            setSelectedLeaveIds([]);
            playRejectSound(sound);
            setNotice(`Marked ${payload.updatedCount} leave request${payload.updatedCount === 1 ? '' : 's'} as Rejected.`);
          } finally {
            setBulkLeaveProcessing(null);
          }
        },
      });
      return;
    }

    setBulkLeaveProcessing(status);
    try {
      const payload = await bulkUpdateLeavesStatusApi(ids, status);
      applyBootstrap(payload);
      setSelectedLeaveIds([]);
      playSuccessSound(sound);
      setNotice(`Marked ${payload.updatedCount} leave request${payload.updatedCount === 1 ? '' : 's'} as ${status}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update selected leave requests.');
    } finally {
      setBulkLeaveProcessing(null);
    }
  }

  function handleBulkDeleteLeaves() {
    const count = selectedLeaveIds.length;
    if (!count || bulkLeaveProcessing) return;
    const ids = [...selectedLeaveIds];
    playNoticeSound(sound);
    openConfirm({
      title: `Delete ${count} leave request${count === 1 ? '' : 's'}`,
      message: `Permanently delete ${count} selected leave request${count === 1 ? '' : 's'}? This cannot be undone.`,
      confirmLabel: `Delete ${count}`,
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        setBulkLeaveProcessing('delete');
        try {
          const payload = await bulkDeleteLeavesApi(ids);
          applyBootstrap(payload);
          setSelectedLeaveIds([]);
          playRejectSound(sound);
          setNotice(`Deleted ${payload.deletedCount} leave request${payload.deletedCount === 1 ? '' : 's'}.`);
        } finally {
          setBulkLeaveProcessing(null);
        }
      },
    });
  }

  // ===== Travel Requests CRUD & Bulk =====

  async function handleRequestTravel(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const title = travelForm.title.trim();
    const who = travelForm.who.trim();
    const dates = travelForm.dates.trim();
    if (!title || !who || !dates) {
      playRejectSound(sound);
      setTravelFormError('Enter trip title, traveler name, and dates.');
      return;
    }

    setTravelFormError('');
    setSubmittingTravel(true);
    try {
      const payload = await createTravelRequestApi({
        title,
        who,
        dates,
        costDollars: Number(travelForm.costDollars) || 0,
        route: travelForm.route.trim(),
        notes: travelForm.notes.trim(),
      });
      applyBootstrap(payload);
      playSuccessSound(sound);
      setNotice(`Travel request submitted for ${who}.`);
      setTravelForm({
        title: '',
        who: sessionUser?.name ?? '',
        route: '',
        dates: '',
        costDollars: '',
        notes: '',
      });
      setShowRequestTravel(false);
    } catch (err) {
      playRejectSound(sound);
      setTravelFormError(err instanceof Error ? err.message : 'Unable to submit travel request.');
    } finally {
      setSubmittingTravel(false);
    }
  }

  function startEditTravel(trip: TravelRequest) {
    playNoticeSound(sound);
    setTravelEditError('');
    setTravelEditForm({
      title: trip.title,
      who: trip.who,
      route: trip.route ?? '',
      dates: trip.dates,
      costDollars: parseDollarsFromCost(trip.cost),
      notes: trip.notes ?? '',
    });
    setEditingTravel(true);
  }

  async function handleSaveTravelEdit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!selectedTravel || savingTravelEdit) return;
    const title = travelEditForm.title.trim();
    const who = travelEditForm.who.trim();
    const dates = travelEditForm.dates.trim();
    if (!title || !who || !dates) {
      playRejectSound(sound);
      setTravelEditError('Trip title, traveler name, and dates are required.');
      return;
    }

    setTravelEditError('');
    setSavingTravelEdit(true);
    try {
      const payload = await updateTravelRequestApi(selectedTravel.id, {
        title,
        who,
        dates,
        costDollars: Math.max(0, Number(travelEditForm.costDollars) || 0),
        route: travelEditForm.route.trim(),
        notes: travelEditForm.notes.trim(),
      });
      applyBootstrap(payload);
      setEditingTravel(false);
      playSuccessSound(sound);
      setNotice(`Updated travel "${title}".`);
    } catch (err) {
      playRejectSound(sound);
      setTravelEditError(err instanceof Error ? err.message : 'Unable to update travel request.');
    } finally {
      setSavingTravelEdit(false);
    }
  }

  function handleDeleteTravel(trip: TravelRequest) {
    playNoticeSound(sound);
    openConfirm({
      title: 'Delete travel request',
      message: `Delete "${trip.title}" for ${trip.who}? This action cannot be undone.`,
      confirmLabel: 'Delete Trip',
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        const payload = await deleteTravelRequestApi(trip.id);
        applyBootstrap(payload);
        setSelectedTravel(null);
        setEditingTravel(false);
        playRejectSound(sound);
        setNotice(`Deleted travel request "${trip.title}".`);
      },
    });
  }

  async function handleBulkTravelStatus(status: 'Pending' | 'Approved' | 'Rejected') {
    if (!selectedTravelIds.length || bulkTravelProcessing) return;
    const ids = [...selectedTravelIds];
    if (status === 'Rejected') {
      playNoticeSound(sound);
      openConfirm({
        title: `Reject ${ids.length} travel request${ids.length === 1 ? '' : 's'}`,
        message: `Confirm rejecting ${ids.length} selected travel request${ids.length === 1 ? '' : 's'}?`,
        confirmLabel: `Reject ${ids.length}`,
        tone: 'danger',
        onConfirm: async () => {
          setBulkTravelProcessing('Rejected');
          try {
            const payload = await bulkUpdateTravelStatusApi(ids, 'Rejected');
            applyBootstrap(payload);
            setSelectedTravelIds([]);
            playRejectSound(sound);
            setNotice(`Marked ${payload.updatedCount} travel request${payload.updatedCount === 1 ? '' : 's'} as Rejected.`);
          } finally {
            setBulkTravelProcessing(null);
          }
        },
      });
      return;
    }

    setBulkTravelProcessing(status);
    try {
      const payload = await bulkUpdateTravelStatusApi(ids, status);
      applyBootstrap(payload);
      setSelectedTravelIds([]);
      playSuccessSound(sound);
      setNotice(`Marked ${payload.updatedCount} travel request${payload.updatedCount === 1 ? '' : 's'} as ${status}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update selected travel requests.');
    } finally {
      setBulkTravelProcessing(null);
    }
  }

  function handleBulkDeleteTravel() {
    const count = selectedTravelIds.length;
    if (!count || bulkTravelProcessing) return;
    const ids = [...selectedTravelIds];
    playNoticeSound(sound);
    openConfirm({
      title: `Delete ${count} travel request${count === 1 ? '' : 's'}`,
      message: `Permanently delete ${count} selected travel request${count === 1 ? '' : 's'}? This cannot be undone.`,
      confirmLabel: `Delete ${count}`,
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        setBulkTravelProcessing('delete');
        try {
          const payload = await bulkDeleteTravelApi(ids);
          applyBootstrap(payload);
          setSelectedTravelIds([]);
          playRejectSound(sound);
          setNotice(`Deleted ${payload.deletedCount} travel request${payload.deletedCount === 1 ? '' : 's'}.`);
        } finally {
          setBulkTravelProcessing(null);
        }
      },
    });
  }

  // ===== Payroll CRUD & Bulk =====

  async function handleSwitchPayrollPeriod(nextPeriod: string) {
    if (!/^\d{4}-\d{2}$/.test(nextPeriod) || switchingPeriod) return;
    setSelectedPeriod(nextPeriod);
    setSwitchingPeriod(true);
    try {
      const payload = await fetchHrBootstrap(nextPeriod);
      applyBootstrap(payload);
      playSwitchSound(sound, true);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to load payroll period.');
    } finally {
      setSwitchingPeriod(false);
    }
  }

  function handleRunPayroll() {
    if (runningPayroll) return;
    if (employees.length === 0) {
      playRejectSound(sound);
      setNotice('Add employees to the directory before running payroll.');
      return;
    }
    playNoticeSound(sound);
    openConfirm({
      title: 'Confirm payroll run',
      message: `Calculate and finalize ${metrics.payrollPeriodLabel} (${selectedPeriod}) payroll for ${employees.length} employee${employees.length === 1 ? '' : 's'}?`,
      confirmLabel: 'Run Payroll',
      tone: 'primary',
      onConfirm: async () => {
        setRunningPayroll(true);
        try {
          const payload = await runPayrollApi(selectedPeriod);
          applyBootstrap(payload);
          playSuccessSound(sound);
          setNotice(`${payload.metrics.payrollPeriodLabel} payroll processed.`);
        } finally {
          setRunningPayroll(false);
        }
      },
    });
  }

  async function handleTogglePayslipStatus(entry: PayrollEntry) {
    if (togglingPayslipStatus) return;
    const nextStatus: PayrollStatus = entry.status === 'Paid' ? 'Processing' : 'Paid';
    setTogglingPayslipStatus(true);
    try {
      const payload = await updatePayrollEntryApi(entry.id, nextStatus);
      applyBootstrap(payload);
      playSwitchSound(sound, nextStatus === 'Paid');
      setNotice(`${entry.name}'s payslip marked ${nextStatus}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update payslip status.');
    } finally {
      setTogglingPayslipStatus(false);
    }
  }

  function handleDeletePayslip(entry: PayrollEntry) {
    playNoticeSound(sound);
    openConfirm({
      title: 'Delete payslip',
      message: `Remove ${entry.name}'s payslip for ${entry.period}? This action cannot be undone.`,
      confirmLabel: 'Delete Payslip',
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        const payload = await deletePayrollEntryApi(entry.id);
        applyBootstrap(payload);
        setSelectedPayslip(null);
        playRejectSound(sound);
        setNotice(`Deleted payslip for ${entry.name}.`);
      },
    });
  }

  async function handleBulkPayrollStatus(status: PayrollStatus) {
    if (!selectedPayrollIds.length || bulkPayrollProcessing) return;
    setBulkPayrollProcessing(status);
    try {
      const payload = await bulkUpdatePayrollStatusApi(selectedPayrollIds, status, selectedPeriod);
      applyBootstrap(payload);
      setSelectedPayrollIds([]);
      playSuccessSound(sound);
      setNotice(`Marked ${payload.updatedCount} payslip${payload.updatedCount === 1 ? '' : 's'} as ${status}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to update selected payslips.');
    } finally {
      setBulkPayrollProcessing(null);
    }
  }

  function handleBulkDeletePayroll() {
    const count = selectedPayrollIds.length;
    if (!count || bulkPayrollProcessing) return;
    const ids = [...selectedPayrollIds];
    playNoticeSound(sound);
    openConfirm({
      title: `Delete ${count} payslip${count === 1 ? '' : 's'}`,
      message: `Permanently delete ${count} selected payslip${count === 1 ? '' : 's'} from ${metrics.payrollPeriodLabel}? This cannot be undone.`,
      confirmLabel: `Delete ${count}`,
      tone: 'danger',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        setBulkPayrollProcessing('delete');
        try {
          const payload = await bulkDeletePayrollApi(ids, selectedPeriod);
          applyBootstrap(payload);
          setSelectedPayrollIds([]);
          playRejectSound(sound);
          setNotice(`Deleted ${payload.deletedCount} payslip${payload.deletedCount === 1 ? '' : 's'}.`);
        } finally {
          setBulkPayrollProcessing(null);
        }
      },
    });
  }

  function handleExportPayrollCsv(rows: PayrollEntry[], label = selectedPeriod) {
    if (!rows.length) {
      playNoticeSound(sound);
      setNotice('Run payroll or select payslips before exporting CSV.');
      return;
    }
    const header = 'period,name,dept,gross,tax,net,status';
    const body = rows
      .map((r) =>
        [r.period, r.name, r.dept, r.gross, r.tax, r.net, r.status]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bolek-hris-payroll-${label}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    playSuccessSound(sound);
    setNotice(`Exported ${rows.length} payslip${rows.length === 1 ? '' : 's'} to CSV.`);
  }

  function handleDownloadPayslip(entry: PayrollEntry) {
    playSuccessSound(sound);
    const lines = [
      'BOLEK HRIS — PAYSLIP SUMMARY',
      '============================',
      `Employee:   ${entry.name}`,
      `Department: ${entry.dept}`,
      `Pay Period: ${entry.period}`,
      `Gross Pay:  ${entry.gross}`,
      `Tax:        ${entry.tax}`,
      `Net Pay:    ${entry.net}`,
      `Status:     ${entry.status}`,
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `payslip-${entry.period}-${entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice(`Payslip downloaded for ${entry.name}.`);
  }

  // ===== Attendance, Notifications, Profile & Preferences =====

  async function handleRecordAttendance() {
    if (recordingAttendance) return;
    setRecordingAttendance(true);
    try {
      const payload = await recordAttendanceApi();
      applyBootstrap(payload);
      playSuccessSound(sound);
      setNotice('Daily attendance snapshot recorded.');
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to record attendance.');
    } finally {
      setRecordingAttendance(false);
    }
  }

  async function handleMarkAllNotificationsRead() {
    if (notifActionLoading) return;
    setNotifActionLoading(true);
    try {
      const payload = await markAllNotificationsReadApi();
      applyBootstrap(payload);
      playSwitchSound(sound, false);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to mark notifications read.');
    } finally {
      setNotifActionLoading(false);
    }
  }

  async function handleClearReadNotifications() {
    if (notifActionLoading) return;
    setNotifActionLoading(true);
    try {
      const payload = await clearReadNotificationsApi();
      applyBootstrap(payload);
      playNoticeSound(sound);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to clear read notifications.');
    } finally {
      setNotifActionLoading(false);
    }
  }

  async function handleSendTestNotification() {
    if (sendingTestMail || !sessionUser) return;
    setSendingTestMail(true);
    try {
      await sendNotificationEmail({
        to: sessionUser.email,
        recipientName: sessionUser.name,
        category: 'Confirmation',
        headline: 'Bolek HRIS Email Confirmed',
        summary: 'Your transactional email notifications for Bolek HRIS are verified.',
        details: [
          { label: 'Recipient', value: sessionUser.email },
          { label: 'Workspace', value: 'Bolek HRIS' },
        ],
      });
      playSuccessSound(sound);
      setNotice(`Confirmation email sent to ${sessionUser.email}.`);
    } catch (err) {
      playRejectSound(sound);
      setNotice(err instanceof Error ? err.message : 'Unable to send confirmation email.');
    } finally {
      setSendingTestMail(false);
    }
  }

  async function handleSaveProfile(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!sessionUser || savingProfile) return;
    const name = profileForm.name.trim();
    if (name.length < 2) {
      playRejectSound(sound);
      setProfileFormError('Display name must be at least 2 characters.');
      return;
    }

    setProfileFormError('');
    setSavingProfile(true);
    try {
      const res = await updateProfileApi({
        name,
        role: profileForm.role.trim() || sessionUser.role,
        location: profileForm.location.trim() || sessionUser.location,
      });
      setSessionUser(res.user);
      applyBootstrap(res);
      setProfileModalOpen(false);
      playSuccessSound(sound);
      setNotice('Profile updated.');
    } catch (err) {
      playRejectSound(sound);
      setProfileFormError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleRegisterPasskey(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!sessionUser) return;

    setPasskeyError('');
    setRegisteringPasskey(true);
    try {
      const result = await registerPasskey({
        email: sessionUser.email,
        name: sessionUser.name,
        label: passkeyLabel.trim() || 'Work Device',
      });
      setSessionUser(result.user);
      setPasskeys((prev) => [result.passkey, ...prev.filter((p) => p.id !== result.passkey.id)]);
      setPasskeyModalOpen(false);
      setPasskeyLabel('Work Device');
      playSuccessSound(sound);
      setNotice(`Passkey "${result.passkey.label}" registered.`);
    } catch (err) {
      playRejectSound(sound);
      setPasskeyError(err instanceof Error ? err.message : 'Passkey registration failed.');
    } finally {
      setRegisteringPasskey(false);
    }
  }

  function handleRemovePasskey(item: PasskeyItem) {
    playNoticeSound(sound);
    openConfirm({
      title: 'Delete passkey',
      message: `Remove "${item.label}" from your sign-in passkeys? You will no longer be able to sign in with this passkey.`,
      confirmLabel: 'Delete Passkey',
      tone: 'danger',
      gifSrc: '/assets/gifs/bolek-passkey.gif',
      requireConfirmationText: 'DELETE',
      onConfirm: async () => {
        await deletePasskey(item.id);
        setPasskeys((prev) => prev.filter((p) => p.id !== item.id));
        playRejectSound(sound);
        setNotice(`Passkey "${item.label}" removed.`);
      },
    });
  }

  function handleLogout() {
    playNoticeSound(sound);
    openConfirm({
      title: 'Sign out',
      message: 'End your current Bolek HRIS session on this browser?',
      confirmLabel: 'Sign out',
      tone: 'primary',
      onConfirm: async () => {
        await logoutSession().catch(() => {});
        setSessionUser(null);
        playSwitchSound(sound, false);
        setNotice('Signed out of Bolek HRIS.');
        navigate('/login');
      },
    });
  }

  async function updatePreference(
    key: string,
    patch: Partial<{ tone: NavTone; compact: boolean; sound: boolean; emailAlerts: boolean }>,
  ) {
    const prev = { tone, compact, sound, emailAlerts };
    if (patch.tone !== undefined) setTone(patch.tone);
    if (patch.compact !== undefined) setCompact(patch.compact);
    if (patch.sound !== undefined) setSound(patch.sound);
    if (patch.emailAlerts !== undefined) setEmailAlerts(patch.emailAlerts);

    setSavingPrefKey(key);
    try {
      const saved = await savePreferencesApi(patch);
      setTone(saved.tone);
      setCompact(saved.compact);
      setSound(saved.sound);
      setEmailAlerts(saved.emailAlerts);
    } catch (err) {
      setTone(prev.tone);
      setCompact(prev.compact);
      setSound(prev.sound);
      setEmailAlerts(prev.emailAlerts);
      playRejectSound(prev.sound);
      setNotice(err instanceof Error ? err.message : 'Unable to save workspace setting.');
    } finally {
      setSavingPrefKey(null);
    }
  }

  function inspectApprovalItem(item: ApprovalItem) {
    playNoticeSound(sound);
    if (item.category === 'leave') {
      const matched = leaves.find((l) => l.id === item.id);
      if (matched) {
        setSelectedLeave(matched);
        return;
      }
      goToTab(2);
      return;
    }
    if (item.category === 'travel') {
      const matched = travelRequests.find((t) => t.id === item.id);
      if (matched) {
        setEditingTravel(false);
        setSelectedTravel(matched);
        return;
      }
      goToTab(4);
    }
  }

  const pageTitle = isLoginRoute ? 'Sign In' : VIEW_TITLES[tab];

  const settingsRows: Array<{
    key: string;
    label: string;
    valueLabel: string;
    checked: boolean;
    onToggle: () => void;
  }> = [
    {
      key: 'tone',
      label: 'Tone',
      valueLabel: tone === 'dark' ? 'Slate' : 'Light',
      checked: tone === 'dark',
      onToggle: () => {
        const nextTone: NavTone = tone === 'dark' ? 'light' : 'dark';
        playSwitchSound(sound, nextTone === 'dark');
        void updatePreference('tone', { tone: nextTone });
      },
    },
    {
      key: 'compact',
      label: 'Compact',
      valueLabel: compact ? 'On' : 'Off',
      checked: compact,
      onToggle: () => {
        const nextCompact = !compact;
        playSwitchSound(sound, nextCompact);
        void updatePreference('compact', { compact: nextCompact });
      },
    },
    {
      key: 'sound',
      label: 'Sound',
      valueLabel: sound ? 'On' : 'Off',
      checked: sound,
      onToggle: () => {
        const nextSound = !sound;
        playSwitchSound(true, nextSound);
        void updatePreference('sound', { sound: nextSound });
      },
    },
    {
      key: 'emailAlerts',
      label: 'Email alerts',
      valueLabel: emailAlerts ? 'On' : 'Off',
      checked: emailAlerts,
      onToggle: () => {
        const nextAlerts = !emailAlerts;
        playSwitchSound(sound, nextAlerts);
        void updatePreference('emailAlerts', { emailAlerts: nextAlerts });
      },
    },
  ];

  // ===== Workspace Skeleton for initial load =====
  const isInitialDataLoading =
    workspaceLoading &&
    !employees.length &&
    !approvals.length &&
    !leaves.length &&
    !payrollRows.length &&
    !travelRequests.length;

  const loadingSkeletonView = (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <GlassCard key={i} className="p-6 h-28">
            <div className="h-3 w-20 bg-[#E5E7EB] rounded" />
            <div className="h-8 w-24 bg-[#D1D5DB] rounded mt-4" />
          </GlassCard>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <GlassCard className="lg:col-span-3 p-6 h-72">
          <div className="h-4 w-32 bg-[#E5E7EB] rounded mb-4" />
          <div className="h-52 w-full bg-[#F3F4F6] rounded-2xl" />
        </GlassCard>
        <GlassCard className="lg:col-span-2 p-6 h-72">
          <div className="h-4 w-32 bg-[#E5E7EB] rounded mb-4" />
          <div className="h-52 w-full bg-[#F3F4F6] rounded-2xl" />
        </GlassCard>
      </div>
    </div>
  );

  // ===== TAB 0: DASHBOARD =====
  const dashboardView = isInitialDataLoading ? (
    loadingSkeletonView
  ) : (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {(
          [
            {
              label: 'Employees',
              val: metrics.totalHeadcount.toLocaleString(),
              icon: 'users',
              onClick: () => {
                playDropSound(sound);
                goToTab(1);
              },
            },
            {
              label: 'Present',
              val: metrics.presentRate,
              icon: 'pulse',
              onClick: () => {
                playRippleSound(sound);
                document
                  .getElementById('attendance-panel')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              },
            },
            {
              label: 'Pending',
              val: String(metrics.pendingCount),
              icon: 'clock',
              onClick: () => {
                playDropSound(sound);
                setLeaveFilter('Pending');
                goToTab(2);
              },
            },
            {
              label: 'Payroll',
              val: metrics.payrollFormatted,
              icon: 'currency',
              onClick: () => {
                playDropSound(sound);
                goToTab(3);
              },
            },
          ] as Array<{ label: string; val: string; icon: UiIconName; onClick: () => void }>
        ).map((kpi) => (
          <GlassCard key={kpi.label} className="p-4 sm:p-6 lg:p-8">
            <button
              type="button"
              data-sound-handled="true"
              onClick={kpi.onClick}
              className="w-full text-left bg-transparent border-0 p-0 cursor-pointer"
            >
              <div className="flex justify-between items-start gap-2">
                <p className="text-[11px] sm:text-xs font-semibold text-[var(--muted)] uppercase tracking-wide">
                  {kpi.label}
                </p>
                <span className="kpi-icon !w-8 !h-8 sm:!w-9 sm:!h-9 shrink-0">
                  <UiIcon name={kpi.icon} size={16} />
                </span>
              </div>
              <p className="font-display text-[clamp(22px,3vw,34px)] font-bold mt-3 sm:mt-4 tabular">
                {kpi.val}
              </p>
            </button>
          </GlassCard>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 sm:gap-6">
        <div id="attendance-panel" className="lg:col-span-3">
          <GlassCard className="p-4 sm:p-6 lg:p-8 h-full">
            <div className="flex items-center justify-between gap-3 mb-5 sm:mb-6">
              <h2 className="font-display font-bold">Attendance</h2>
              <button
                type="button"
                disabled={recordingAttendance || employees.length === 0}
                aria-busy={recordingAttendance}
                data-sound-handled="true"
                onClick={handleRecordAttendance}
                className="btn-ghost !py-1.5 !px-3.5 !text-xs"
              >
                {recordingAttendance ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block animate-spin">
                      <UiIcon name="loader" size={13} />
                    </span>
                    Recording…
                  </span>
                ) : (
                  'Record Snapshot'
                )}
              </button>
            </div>
            {metrics.attendanceSeries.length > 0 ? (
              <div className="h-[220px] sm:h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.attendanceSeries}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,.08)" />
                    <XAxis
                      dataKey="d"
                      tick={{ fontSize: 12, fill: '#6B6B6B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 12, fill: '#6B6B6B' }}
                      axisLine={false}
                      tickLine={false}
                      width={32}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(255,255,255,.96)',
                        borderRadius: 16,
                        border: '1px solid #E5E5E5',
                        boxShadow: '0 10px 24px -10px rgba(0,0,0,.18)',
                      }}
                      formatter={(value) => [`${value ?? ''}%`, 'Attendance']}
                    />
                    <Bar dataKey="v" fill="#6B7280" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[220px] sm:h-[240px] grid place-items-center text-center text-sm text-[var(--muted)]">
                <div className="space-y-2">
                  <p>No attendance snapshots recorded yet.</p>
                  {employees.length === 0 && (
                    <button
                      type="button"
                      data-sound-handled="true"
                      onClick={() => goToTab(1)}
                      className="btn-ghost !text-xs"
                    >
                      Add Employees
                    </button>
                  )}
                </div>
              </div>
            )}
          </GlassCard>
        </div>

        <GlassCard className="lg:col-span-2 p-4 sm:p-6 lg:p-8">
          <h2 className="font-display font-bold">Departments</h2>
          {metrics.departmentSeries.length > 0 ? (
            <>
              <div className="h-[180px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.departmentSeries}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {metrics.departmentSeries.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(255,255,255,.96)',
                        borderRadius: 16,
                        border: '1px solid #E5E5E5',
                        boxShadow: '0 10px 24px -10px rgba(0,0,0,.18)',
                      }}
                      formatter={(value) => [`${value ?? ''}%`, 'Share']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-4">
                {metrics.departmentSeries.map((entry) => (
                  <button
                    key={entry.name}
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playDropSound(sound);
                      setDeptFilter(entry.name);
                      goToTab(1);
                    }}
                    className="w-full flex justify-between text-sm px-2 py-1.5 -mx-2 rounded-xl hover:bg-black/[0.03] transition cursor-pointer bg-transparent border-0 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <i className="w-2.5 h-2.5 rounded-full" style={{ background: entry.color }} />
                      {entry.name}
                    </span>
                    <b className="tabular">
                      {entry.count} ({entry.value}%)
                    </b>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="h-[220px] grid place-items-center text-center text-sm text-[var(--muted)]">
              <p>Department distribution updates as employees are added.</p>
            </div>
          )}
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 sm:gap-6">
        <GlassCard className="lg:col-span-3 p-4 sm:p-6 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {filteredApprovals.length > 0 && (
                <input
                  ref={selectAllApprovalsRef}
                  type="checkbox"
                  checked={allVisibleApprovalsSelected}
                  aria-label="Select all visible approvals"
                  data-sound-handled="true"
                  onChange={() =>
                    toggleSelectAll(
                      visibleApprovalIds,
                      allVisibleApprovalsSelected,
                      setSelectedApprovalIds,
                    )
                  }
                  className="bulk-checkbox"
                />
              )}
              <h2 className="font-display font-bold">Approvals</h2>
              <span className="text-xs font-semibold text-[var(--muted)] tabular">
                {metrics.pendingCount} pending
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['Pending', 'All', 'Approved', 'Rejected'] as StatusFilter[]).map((status) => {
                const cnt =
                  status === 'All'
                    ? approvals.length
                    : approvals.filter((a) => a.status === status).length;
                return (
                  <button
                    key={status}
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playSwitchSound(sound, true);
                      setApprovalFilter(status);
                      setSelectedApprovalIds([]);
                    }}
                    className={`chip !min-h-[34px] !py-1 !px-3 !text-[11px] ${
                      approvalFilter === status ? 'chip-active' : ''
                    }`}
                  >
                    {status} ({cnt})
                  </button>
                );
              })}
            </div>
          </div>

          {selectedApprovalIds.length > 0 && (
            <div className="mt-3 rounded-2xl bg-[#F3F5F8] border border-[#E4E7EC] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#374151] tabular">
                {selectedApprovalIds.length} selected
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(bulkApprovalProcessing)}
                  data-sound-handled="true"
                  onClick={() => void handleBulkApprovalDecision('Approved')}
                  className="btn-primary !min-h-[32px] !py-1 !px-3 !text-xs"
                >
                  {bulkApprovalProcessing === 'Approved' ? 'Approving…' : 'Approve'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(bulkApprovalProcessing)}
                  data-sound-handled="true"
                  onClick={() => void handleBulkApprovalDecision('Rejected')}
                  className="btn-danger !min-h-[32px] !py-1 !px-3 !text-xs"
                >
                  {bulkApprovalProcessing === 'Rejected' ? 'Rejecting…' : 'Reject'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(bulkApprovalProcessing)}
                  data-sound-handled="true"
                  onClick={() => void handleBulkApprovalDecision('Pending')}
                  className="btn-ghost !min-h-[32px] !py-1 !px-3 !text-xs"
                >
                  Mark Pending
                </button>
                <button
                  type="button"
                  disabled={Boolean(bulkApprovalProcessing)}
                  data-sound-handled="true"
                  onClick={() => setSelectedApprovalIds([])}
                  className="text-xs font-semibold text-[var(--muted)] hover:text-[#374151] px-2"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="divide-y divide-[#EFEFEF] mt-3">
            {filteredApprovals.map((item) => {
              const isBusy = Boolean(processingIds[item.id]);
              const isSelected = selectedApprovalSet.has(item.id);
              return (
                <div key={item.id} className="py-3.5 flex flex-wrap items-center gap-3">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`Select ${item.name}`}
                    data-sound-handled="true"
                    onChange={() => toggleSelection(item.id, setSelectedApprovalIds)}
                    className="bulk-checkbox"
                  />
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={() => inspectApprovalItem(item)}
                    className="flex-1 min-w-[140px] flex items-center gap-3 text-left bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <Avatar initials={item.initials} color="#6B7280" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{item.name}</p>
                      <p className="text-xs text-[var(--muted)] truncate">
                        {item.type} · {item.dates}
                      </p>
                    </div>
                  </button>
                  <StatusBadge status={item.status} />
                  {item.status === 'Pending' ? (
                    <div className="flex gap-2 w-full sm:w-auto">
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-busy={isBusy}
                        data-sound-handled="true"
                        onClick={() => void syncDecisionById(item.id, item.name, 'Approved')}
                        className="btn-primary flex-1 sm:flex-initial !py-2 !px-4 !text-xs !min-h-[40px]"
                      >
                        {isBusy ? (
                          <span className="inline-block animate-spin">
                            <UiIcon name="loader" size={14} color="white" />
                          </span>
                        ) : (
                          <UiIcon name="check" size={14} color="white" />
                        )}
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        data-sound-handled="true"
                        onClick={() => requestRejectDecision(item.id, item.name, 'request')}
                        className="btn-danger flex-1 sm:flex-initial !min-h-[40px]"
                      >
                        <UiIcon name="close" size={14} /> Reject
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-busy={isBusy}
                      data-sound-handled="true"
                      onClick={() => void syncDecisionById(item.id, item.name, 'Pending')}
                      className="btn-ghost !min-h-[36px] !py-1.5 !px-3 !text-xs"
                    >
                      <UiIcon name="rotateCcw" size={13} /> Mark Pending
                    </button>
                  )}
                </div>
              );
            })}
            {!filteredApprovals.length && (
              <div className="py-8 text-center text-sm text-[var(--muted)] space-y-2">
                <p>
                  {search
                    ? `No approvals match “${search}”.`
                    : `No ${approvalFilter === 'All' ? '' : approvalFilter.toLowerCase() + ' '}approvals found.`}
                </p>
                {approvalFilter !== 'All' && approvals.length > 0 && (
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={() => setApprovalFilter('All')}
                    className="btn-ghost !text-xs"
                  >
                    Show All Approvals
                  </button>
                )}
              </div>
            )}
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-2 p-4 sm:p-6 lg:p-8">
          <h2 className="font-display font-bold">Celebrations</h2>
          <div className="space-y-2 mt-4">
            {metrics.celebrations.map((c) => {
              const matchedEmp = employees.find((e) => e.id === c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  data-sound-handled="true"
                  onClick={() => {
                    if (matchedEmp) {
                      playNoticeSound(sound);
                      setEditingEmployee(false);
                      setSelectedEmployee(matchedEmp);
                    }
                  }}
                  className="w-full flex items-center gap-3 p-2 -mx-2 rounded-2xl hover:bg-black/[0.03] transition text-left cursor-pointer bg-transparent border-0"
                >
                  <Avatar initials={c.initials} color={c.color} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{c.name}</p>
                    <p className="text-xs text-[var(--muted)]">{c.date}</p>
                  </div>
                </button>
              );
            })}
            {!metrics.celebrations.length && (
              <p className="py-6 text-sm text-center text-[var(--muted)]">
                Work anniversaries appear here once employees are onboarded.
              </p>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );

  // ===== TAB 1: EMPLOYEES =====
  const employeesView = isInitialDataLoading ? (
    loadingSkeletonView
  ) : (
    <div
      className={
        selectedEmployeeIds.length > 0
          ? 'space-y-5 sm:space-y-6 pb-24 sm:pb-16'
          : 'space-y-5 sm:space-y-6'
      }
    >
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleCsvFileSelected}
      />

      <AnimatePresence initial={false}>
        {showAddEmployee && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <GlassCard className="p-4 sm:p-6 lg:p-8">
              <h2 className="font-display font-bold mb-4">Add Employee</h2>
              <form
                onSubmit={handleAddEmployee}
                noValidate
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <input
                  required
                  value={employeeForm.name}
                  onChange={(ev) => {
                    setEmployeeForm({ ...employeeForm, name: ev.target.value });
                    if (employeeFormError) setEmployeeFormError('');
                  }}
                  placeholder="Full name"
                  className="field"
                />
                <input
                  type="email"
                  required
                  value={employeeForm.email}
                  onChange={(ev) => {
                    setEmployeeForm({ ...employeeForm, email: ev.target.value });
                    if (employeeFormError) setEmployeeFormError('');
                  }}
                  placeholder="Work email"
                  className="field"
                />
                <input
                  required
                  value={employeeForm.role}
                  onChange={(ev) => {
                    setEmployeeForm({ ...employeeForm, role: ev.target.value });
                    if (employeeFormError) setEmployeeFormError('');
                  }}
                  placeholder="Role"
                  className="field"
                />
                <select
                  value={employeeForm.dept}
                  onChange={(ev) =>
                    setEmployeeForm({
                      ...employeeForm,
                      dept: ev.target.value as Department,
                    })
                  }
                  className="field"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  value={employeeForm.location}
                  onChange={(ev) =>
                    setEmployeeForm({ ...employeeForm, location: ev.target.value })
                  }
                  placeholder="Location"
                  className="field"
                />
                <input
                  type="number"
                  min={0}
                  value={employeeForm.salaryGross}
                  onChange={(ev) =>
                    setEmployeeForm({ ...employeeForm, salaryGross: ev.target.value })
                  }
                  placeholder="Monthly gross ($)"
                  className="field"
                />
                <input
                  type="date"
                  value={employeeForm.hireDate}
                  onChange={(ev) =>
                    setEmployeeForm({ ...employeeForm, hireDate: ev.target.value })
                  }
                  aria-label="Hire date"
                  className="field"
                />
                <button
                  type="submit"
                  disabled={saving}
                  aria-busy={saving}
                  data-sound-handled="true"
                  className="btn-primary !py-3"
                >
                  {saving ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-block animate-spin">
                        <UiIcon name="loader" size={15} color="white" />
                      </span>
                      Saving…
                    </span>
                  ) : (
                    'Save employee'
                  )}
                </button>
                {employeeFormError && (
                  <p className="sm:col-span-2 lg:col-span-4 text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
                    <UiIcon name="alert" size={14} />
                    <span>{employeeFormError}</span>
                  </p>
                )}
              </form>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {DEPT_FILTERS.map((dept) => (
              <button
                key={dept}
                type="button"
                data-sound-handled="true"
                onClick={() => {
                  playSwitchSound(sound, true);
                  setDeptFilter(dept);
                }}
                className={`chip ${deptFilter === dept ? 'chip-active' : ''}`}
              >
                {dept}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={importingCsv}
              aria-busy={importingCsv}
              data-sound-handled="true"
              onClick={() => csvInputRef.current?.click()}
              className="btn-ghost !py-2 !px-3.5 !text-xs"
            >
              {importingCsv ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block animate-spin">
                    <UiIcon name="loader" size={13} />
                  </span>
                  Importing…
                </span>
              ) : (
                'Import CSV'
              )}
            </button>
            <button
              type="button"
              data-sound-handled="true"
              onClick={() => exportEmployeesListCsv(filteredEmployees)}
              className="btn-ghost !py-2 !px-3.5 !text-xs"
            >
              <UiIcon name="download" size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Employee Status Subtabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Active', 'On Leave'] as EmployeeStatusFilter[]).map((status) => {
            const count =
              status === 'All'
                ? employees.length
                : employees.filter((e) => e.status === status).length;
            return (
              <button
                key={status}
                type="button"
                data-sound-handled="true"
                onClick={() => {
                  playSwitchSound(sound, true);
                  setEmployeeStatusFilter(status);
                }}
                className={`chip !min-h-[36px] !py-1.5 !px-3.5 !text-xs ${
                  employeeStatusFilter === status ? 'chip-active' : ''
                }`}
              >
                {status} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="table-desktop">
        <GlassCard className="table-wrap">
          <div className="table-scroll">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-[var(--muted)]">
                  <th className="w-12 pl-6 pr-2 py-4">
                    <div className="flex items-center">
                      <input
                        ref={selectAllEmployeesRef}
                        type="checkbox"
                        checked={allVisibleEmployeesSelected}
                        disabled={!filteredEmployees.length}
                        aria-label="Select all visible employees"
                        data-sound-handled="true"
                        onChange={() =>
                          toggleSelectAll(
                            visibleEmpIds,
                            allVisibleEmployeesSelected,
                            setSelectedEmployeeIds,
                          )
                        }
                        className="bulk-checkbox"
                      />
                    </div>
                  </th>
                  <th className="px-3 py-4 font-semibold">Employee</th>
                  <th className="px-3 py-4 font-semibold">Role</th>
                  <th className="px-3 py-4 font-semibold">Department</th>
                  <th className="px-3 py-4 font-semibold">Location</th>
                  <th className="px-6 py-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => {
                  const isSelected = selectedEmpSet.has(emp.id);
                  return (
                    <tr
                      key={emp.id}
                      className={isSelected ? 'is-selected' : undefined}
                      onClick={() => {
                        playNoticeSound(sound);
                        setEditingEmployee(false);
                        setSelectedEmployee(emp);
                      }}
                    >
                      <td
                        className="w-12 pl-6 pr-2 py-4"
                        onClick={(ev) => ev.stopPropagation()}
                        onPointerDown={(ev) => ev.stopPropagation()}
                      >
                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Select ${emp.name}`}
                            data-sound-handled="true"
                            onChange={() => toggleSelection(emp.id, setSelectedEmployeeIds)}
                            className="bulk-checkbox"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-4">
                        <span className="flex items-center gap-3">
                          <Avatar initials={emp.initials} color={emp.color} />
                          <b>{emp.name}</b>
                        </span>
                      </td>
                      <td className="px-3 py-4 text-[var(--muted)]">{emp.role}</td>
                      <td className="px-3 py-4">{emp.dept}</td>
                      <td className="px-3 py-4">{emp.location}</td>
                      <td className="px-6 py-4">
                        <StatusBadge status={emp.status} />
                      </td>
                    </tr>
                  );
                })}
                {!filteredEmployees.length && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-[var(--muted)]">
                      {search
                        ? `No employees match “${search}”.`
                        : 'No employees match the current filters.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </div>

      <div className="mobile-cards">
        {filteredEmployees.length > 0 && (
          <div className="flex items-center justify-between px-1">
            <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleEmployeesSelected}
                aria-label="Select all visible employees"
                data-sound-handled="true"
                onChange={() =>
                  toggleSelectAll(
                    visibleEmpIds,
                    allVisibleEmployeesSelected,
                    setSelectedEmployeeIds,
                  )
                }
                className="bulk-checkbox"
              />
              <span>
                {allVisibleEmployeesSelected
                  ? `All ${filteredEmployees.length} selected`
                  : `Select all (${filteredEmployees.length})`}
              </span>
            </label>
            {selectedEmployeeIds.length > 0 && (
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => {
                  playNoticeSound(sound);
                  setSelectedEmployeeIds([]);
                }}
                className="text-xs font-semibold text-[#5A6270] hover:text-[#374151]"
              >
                Clear
              </button>
            )}
          </div>
        )}
        {filteredEmployees.map((emp) => {
          const isSelected = selectedEmpSet.has(emp.id);
          return (
            <GlassCard
              key={emp.id}
              className={`p-4 transition-colors ${isSelected ? '!bg-[#F3F5F8] !border-[#5A6270]/30' : ''}`}
            >
              <div className="flex items-start gap-3">
                <div
                  className="pt-2.5"
                  onClick={(ev) => ev.stopPropagation()}
                  onPointerDown={(ev) => ev.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`Select ${emp.name}`}
                    data-sound-handled="true"
                    onChange={() => toggleSelection(emp.id, setSelectedEmployeeIds)}
                    className="bulk-checkbox"
                  />
                </div>
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={() => {
                    playNoticeSound(sound);
                    setEditingEmployee(false);
                    setSelectedEmployee(emp);
                  }}
                  className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <Avatar initials={emp.initials} color={emp.color} />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{emp.name}</p>
                      <p className="text-xs text-[var(--muted)] truncate">{emp.role}</p>
                    </div>
                    <span className="ml-auto shrink-0">
                      <StatusBadge status={emp.status} />
                    </span>
                  </div>
                  <RowPair label="Department" value={emp.dept} />
                  <RowPair label="Location" value={emp.location} />
                </button>
              </div>
            </GlassCard>
          );
        })}
        {!filteredEmployees.length && (
          <GlassCard className="p-6 text-center text-sm text-[var(--muted)]">
            {search ? `No employees match “${search}”.` : 'No employees in the directory yet.'}
          </GlassCard>
        )}
      </div>
    </div>
  );

  // ===== TAB 2: LEAVE =====
  const leaveView = isInitialDataLoading ? (
    loadingSkeletonView
  ) : (
    <div
      className={
        selectedLeaveIds.length > 0
          ? 'space-y-5 sm:space-y-6 pb-24 sm:pb-16'
          : 'space-y-5 sm:space-y-6'
      }
    >
      <datalist id="employee-names-list">
        {employees.map((e) => (
          <option key={e.id} value={e.name} />
        ))}
      </datalist>

      <AnimatePresence initial={false}>
        {showRequestLeave && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <GlassCard className="p-4 sm:p-6 lg:p-8">
              <h2 className="font-display font-bold mb-4">Request Leave</h2>
              <form
                onSubmit={handleRequestLeave}
                noValidate
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <input
                  required
                  list="employee-names-list"
                  value={leaveForm.name}
                  onChange={(ev) => {
                    setLeaveForm({ ...leaveForm, name: ev.target.value });
                    if (leaveFormError) setLeaveFormError('');
                  }}
                  placeholder="Employee name"
                  className="field"
                />
                <select
                  value={leaveForm.type}
                  onChange={(ev) =>
                    setLeaveForm({
                      ...leaveForm,
                      type: ev.target.value as 'Annual' | 'Sick' | 'Casual',
                    })
                  }
                  className="field"
                >
                  <option value="Annual">Annual</option>
                  <option value="Sick">Sick</option>
                  <option value="Casual">Casual</option>
                </select>
                <input
                  required
                  value={leaveForm.dates}
                  onChange={(ev) => {
                    setLeaveForm({ ...leaveForm, dates: ev.target.value });
                    if (leaveFormError) setLeaveFormError('');
                  }}
                  placeholder="Dates (e.g. Dec 15 – Dec 17)"
                  className="field"
                />
                <input
                  value={leaveForm.days}
                  onChange={(ev) => setLeaveForm({ ...leaveForm, days: ev.target.value })}
                  placeholder="Duration (e.g. 3 days)"
                  className="field"
                />
                <input
                  value={leaveForm.reason}
                  onChange={(ev) => setLeaveForm({ ...leaveForm, reason: ev.target.value })}
                  placeholder="Note or reason (optional)"
                  className="field sm:col-span-2 lg:col-span-3"
                />
                <button
                  type="submit"
                  disabled={submittingLeave}
                  aria-busy={submittingLeave}
                  data-sound-handled="true"
                  className="btn-primary !py-3"
                >
                  {submittingLeave ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-block animate-spin">
                        <UiIcon name="loader" size={15} color="white" />
                      </span>
                      Submitting…
                    </span>
                  ) : (
                    'Submit request'
                  )}
                </button>
                {leaveFormError && (
                  <p className="sm:col-span-2 lg:col-span-4 text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
                    <UiIcon name="alert" size={14} />
                    <span>{leaveFormError}</span>
                  </p>
                )}
              </form>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6">
        {[
          ['Annual', String(metrics.leaveBalances.annual)],
          ['Sick', String(metrics.leaveBalances.sick)],
          ['Casual', String(metrics.leaveBalances.casual)],
        ].map(([label, val]) => (
          <GlassCard key={label} className="p-4 sm:p-6 lg:p-8">
            <p className="text-[11px] sm:text-xs font-bold text-[var(--muted)] uppercase">
              {label}
            </p>
            <p className="font-display text-[clamp(28px,4vw,36px)] font-bold mt-3 sm:mt-4 tabular">
              {val}
            </p>
          </GlassCard>
        ))}
      </div>

      {/* Leave Status Subtabs */}
      <div className="flex flex-wrap gap-2">
        {(['All', 'Pending', 'Approved', 'Rejected'] as StatusFilter[]).map((status) => {
          const count =
            status === 'All' ? leaves.length : leaves.filter((l) => l.status === status).length;
          return (
            <button
              key={status}
              type="button"
              data-sound-handled="true"
              onClick={() => {
                playSwitchSound(sound, true);
                setLeaveFilter(status);
              }}
              className={`chip ${leaveFilter === status ? 'chip-active' : ''}`}
            >
              {status} ({count})
            </button>
          );
        })}
      </div>

      <div className="table-desktop">
        <GlassCard className="table-wrap">
          <div className="p-4 sm:p-6 lg:p-8 pb-0">
            <h2 className="font-display font-bold">Requests</h2>
          </div>
          <div className="table-scroll">
            <table className="w-full min-w-[740px] text-sm">
              <thead>
                <tr className="text-left text-[var(--muted)]">
                  <th className="w-12 pl-6 pr-2 py-4">
                    <div className="flex items-center">
                      <input
                        ref={selectAllLeavesRef}
                        type="checkbox"
                        checked={allVisibleLeavesSelected}
                        disabled={!filteredLeaves.length}
                        aria-label="Select all visible leave requests"
                        data-sound-handled="true"
                        onChange={() =>
                          toggleSelectAll(
                            visibleLeaveIds,
                            allVisibleLeavesSelected,
                            setSelectedLeaveIds,
                          )
                        }
                        className="bulk-checkbox"
                      />
                    </div>
                  </th>
                  <th className="px-3 py-4">Employee</th>
                  <th className="px-3 py-4">Type</th>
                  <th className="px-3 py-4">Dates</th>
                  <th className="px-3 py-4">Duration</th>
                  <th className="px-3 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeaves.map((req) => {
                  const isBusy = Boolean(processingIds[req.id]);
                  const isSelected = selectedLeaveSet.has(req.id);
                  return (
                    <tr
                      key={req.id}
                      className={isSelected ? 'is-selected' : undefined}
                      onClick={() => {
                        playNoticeSound(sound);
                        setSelectedLeave(req);
                      }}
                    >
                      <td
                        className="w-12 pl-6 pr-2 py-4"
                        onClick={(ev) => ev.stopPropagation()}
                        onPointerDown={(ev) => ev.stopPropagation()}
                      >
                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Select leave request for ${req.name}`}
                            data-sound-handled="true"
                            onChange={() => toggleSelection(req.id, setSelectedLeaveIds)}
                            className="bulk-checkbox"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-4 font-semibold">{req.name}</td>
                      <td className="px-3 py-4">{req.type}</td>
                      <td className="px-3 py-4">{req.dates}</td>
                      <td className="px-3 py-4">{req.days}</td>
                      <td className="px-3 py-4">
                        <StatusBadge status={req.status} />
                      </td>
                      <td
                        className="px-6 py-4 text-right"
                        onClick={(ev) => ev.stopPropagation()}
                        onPointerDown={(ev) => ev.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          {req.status === 'Pending' ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-busy={isBusy}
                                data-sound-handled="true"
                                onClick={() => void syncDecisionById(req.id, req.name, 'Approved')}
                                className="btn-primary !py-1.5 !px-3.5 !text-xs !min-h-[36px]"
                              >
                                {isBusy ? 'Saving…' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                data-sound-handled="true"
                                onClick={() => requestRejectDecision(req.id, req.name, 'leave request')}
                                className="btn-danger !py-1.5 !px-3.5 !text-xs !min-h-[36px]"
                              >
                                Reject
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              data-sound-handled="true"
                              onClick={() => void syncDecisionById(req.id, req.name, 'Pending')}
                              className="btn-ghost !py-1.5 !px-3 !text-xs !min-h-[36px]"
                            >
                              <UiIcon name="rotateCcw" size={13} /> Mark Pending
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Delete leave request for ${req.name}`}
                            data-sound-handled="true"
                            onClick={() => handleDeleteLeave(req)}
                            className="icon-btn !w-9 !h-9 text-[var(--muted)] hover:text-[#374151]"
                          >
                            <UiIcon name="trash" size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filteredLeaves.length && (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-[var(--muted)]">
                      No leave requests found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </div>

      <div className="mobile-cards">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display font-bold">Requests</h2>
          {filteredLeaves.length > 0 && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleLeavesSelected}
                aria-label="Select all visible leave requests"
                data-sound-handled="true"
                onChange={() =>
                  toggleSelectAll(visibleLeaveIds, allVisibleLeavesSelected, setSelectedLeaveIds)
                }
                className="bulk-checkbox"
              />
              <span>Select all ({filteredLeaves.length})</span>
            </label>
          )}
        </div>
        {filteredLeaves.map((req) => {
          const isBusy = Boolean(processingIds[req.id]);
          const isSelected = selectedLeaveSet.has(req.id);
          return (
            <GlassCard
              key={req.id}
              className={`p-4 ${isSelected ? '!bg-[#F3F5F8] !border-[#5A6270]/30' : ''}`}
            >
              <div className="flex items-start gap-3">
                <div className="pt-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`Select leave request for ${req.name}`}
                    data-sound-handled="true"
                    onChange={() => toggleSelection(req.id, setSelectedLeaveIds)}
                    className="bulk-checkbox"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setSelectedLeave(req);
                    }}
                    className="w-full text-left bg-transparent border-0 p-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <p className="font-semibold text-sm truncate">{req.name}</p>
                      <span className="ml-auto">
                        <StatusBadge status={req.status} />
                      </span>
                    </div>
                    <RowPair label="Type" value={req.type} />
                    <RowPair label="Dates" value={req.dates} />
                    <RowPair label="Duration" value={req.days} />
                  </button>
                  <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-[#F0F0F0]">
                    {req.status === 'Pending' ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          data-sound-handled="true"
                          onClick={() => void syncDecisionById(req.id, req.name, 'Approved')}
                          className="btn-primary flex-1 !py-2 !text-xs"
                        >
                          {isBusy ? 'Saving…' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          data-sound-handled="true"
                          onClick={() => requestRejectDecision(req.id, req.name, 'leave request')}
                          className="btn-danger flex-1 !py-2 !text-xs"
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        data-sound-handled="true"
                        onClick={() => void syncDecisionById(req.id, req.name, 'Pending')}
                        className="btn-ghost flex-1 !py-2 !text-xs"
                      >
                        Mark Pending
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete leave request for ${req.name}`}
                      data-sound-handled="true"
                      onClick={() => handleDeleteLeave(req)}
                      className="btn-danger !py-2 !px-3 !text-xs"
                    >
                      <UiIcon name="trash" size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </GlassCard>
          );
        })}
        {!filteredLeaves.length && (
          <GlassCard className="p-6 text-center text-sm text-[var(--muted)]">
            No leave requests found.
          </GlassCard>
        )}
      </div>
    </div>
  );

  // ===== TAB 3: PAYROLL =====
  const payrollView = isInitialDataLoading ? (
    loadingSkeletonView
  ) : (
    <div
      className={
        selectedPayrollIds.length > 0
          ? 'space-y-5 sm:space-y-6 pb-24 sm:pb-16'
          : 'space-y-5 sm:space-y-6'
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
        <GlassCard className="p-4 sm:p-6 lg:p-8">
          <p className="text-[11px] sm:text-xs font-bold text-[var(--muted)] uppercase">Net</p>
          <p className="font-display text-[clamp(24px,4vw,30px)] font-bold mt-3 sm:mt-4 tabular">
            {metrics.payrollFormatted}
          </p>
        </GlassCard>
        <GlassCard className="p-4 sm:p-6 lg:p-8">
          <p className="text-[11px] sm:text-xs font-bold text-[var(--muted)] uppercase">
            Payslips
          </p>
          <p className="font-display text-[clamp(24px,4vw,30px)] font-bold mt-3 sm:mt-4 tabular">
            {payrollRows.length.toLocaleString()}
          </p>
        </GlassCard>
        <GlassCard className="p-4 sm:p-6 lg:p-8 col-span-2 lg:col-span-1">
          <p className="text-[11px] sm:text-xs font-bold text-[var(--muted)] uppercase">
            Pay period
          </p>
          <p className="font-display text-[clamp(24px,4vw,30px)] font-bold mt-3 sm:mt-4">
            {metrics.payrollPeriodLabel}
          </p>
        </GlassCard>
      </div>

      <GlassCard className="p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-between sm:items-center gap-3 mb-5 sm:mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display font-bold">Trend</h2>
            <input
              type="month"
              value={selectedPeriod}
              disabled={switchingPeriod}
              aria-label="Select pay period"
              onChange={(ev) => {
                if (ev.target.value) void handleSwitchPayrollPeriod(ev.target.value);
              }}
              className="field !w-auto !min-h-[38px] !py-1.5 !px-3 !text-xs font-medium"
            />
            {switchingPeriod && (
              <span className="inline-block animate-spin text-[var(--muted)]">
                <UiIcon name="loader" size={14} />
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-sound-handled="true"
              onClick={() => handleExportPayrollCsv(filteredPayroll, selectedPeriod)}
              className="btn-ghost !py-2 !px-3.5 !text-xs"
            >
              <UiIcon name="download" size={14} /> Export CSV
            </button>
            <button
              type="button"
              disabled={runningPayroll}
              aria-busy={runningPayroll}
              data-sound-handled="true"
              className="btn-primary view-primary !py-2 !px-4 !text-xs"
              onClick={handleRunPayroll}
            >
              {runningPayroll ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block animate-spin">
                    <UiIcon name="loader" size={14} color="white" />
                  </span>
                  Processing Payroll…
                </span>
              ) : (
                'Run Payroll'
              )}
            </button>
          </div>
        </div>
        {metrics.payrollTrendSeries.length > 0 ? (
          <div className="h-[200px] sm:h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.payrollTrendSeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,.08)" />
                <XAxis
                  dataKey="m"
                  tick={{ fontSize: 12, fill: '#6B6B6B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: '#6B6B6B' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    background: 'rgba(255,255,255,.96)',
                    borderRadius: 16,
                    border: '1px solid #E5E5E5',
                    boxShadow: '0 10px 24px -10px rgba(0,0,0,.18)',
                  }}
                  formatter={(value) => [`$${Number(value ?? 0).toLocaleString()}`, 'Net']}
                />
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke="#5A6270"
                  fill="#D1D5DB"
                  fillOpacity={0.48}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[180px] grid place-items-center text-center text-sm text-[var(--muted)]">
            <p>Execute a payroll run to populate monthly disbursement history.</p>
          </div>
        )}
      </GlassCard>

      {/* Payroll Status Subtabs & Saved Periods */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(['All', 'Paid', 'Processing'] as PayrollStatusFilter[]).map((status) => {
            const count =
              status === 'All'
                ? payrollRows.length
                : payrollRows.filter((r) => r.status === status).length;
            return (
              <button
                key={status}
                type="button"
                data-sound-handled="true"
                onClick={() => {
                  playSwitchSound(sound, true);
                  setPayrollFilter(status);
                }}
                className={`chip ${payrollFilter === status ? 'chip-active' : ''}`}
              >
                {status} ({count})
              </button>
            );
          })}
        </div>

        {metrics.availablePayrollPeriods.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {metrics.availablePayrollPeriods.slice(0, 4).map((p) => (
              <button
                key={p}
                type="button"
                data-sound-handled="true"
                onClick={() => void handleSwitchPayrollPeriod(p)}
                className={`chip !min-h-[36px] !py-1 !px-3 !text-xs ${
                  selectedPeriod === p ? 'chip-active' : ''
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="table-desktop">
        <GlassCard className="table-wrap">
          <div className="table-scroll">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="text-left text-[var(--muted)]">
                  <th className="w-12 pl-6 pr-2 py-4">
                    <div className="flex items-center">
                      <input
                        ref={selectAllPayrollRef}
                        type="checkbox"
                        checked={allVisiblePayrollSelected}
                        disabled={!filteredPayroll.length}
                        aria-label="Select all visible payslips"
                        data-sound-handled="true"
                        onChange={() =>
                          toggleSelectAll(
                            visiblePayrollIds,
                            allVisiblePayrollSelected,
                            setSelectedPayrollIds,
                          )
                        }
                        className="bulk-checkbox"
                      />
                    </div>
                  </th>
                  <th className="px-3 py-4">Employee</th>
                  <th className="px-3 py-4">Department</th>
                  <th className="px-3 py-4">Gross</th>
                  <th className="px-3 py-4">Tax</th>
                  <th className="px-3 py-4">Net</th>
                  <th className="px-6 py-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayroll.map((row) => {
                  const isSelected = selectedPayrollSet.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      className={isSelected ? 'is-selected' : undefined}
                      onClick={() => {
                        playNoticeSound(sound);
                        setSelectedPayslip(row);
                      }}
                    >
                      <td
                        className="w-12 pl-6 pr-2 py-4"
                        onClick={(ev) => ev.stopPropagation()}
                        onPointerDown={(ev) => ev.stopPropagation()}
                      >
                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Select payslip for ${row.name}`}
                            data-sound-handled="true"
                            onChange={() => toggleSelection(row.id, setSelectedPayrollIds)}
                            className="bulk-checkbox"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-4 font-semibold">{row.name}</td>
                      <td className="px-3 py-4">{row.dept}</td>
                      <td className="px-3 py-4 tabular">{row.gross}</td>
                      <td className="px-3 py-4 tabular">{row.tax}</td>
                      <td className="px-3 py-4 font-bold tabular">{row.net}</td>
                      <td className="px-6 py-4">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  );
                })}
                {!filteredPayroll.length && (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-[var(--muted)]">
                      No payslips generated for {metrics.payrollPeriodLabel} yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </GlassCard>
      </div>

      <div className="mobile-cards">
        {filteredPayroll.length > 0 && (
          <div className="flex items-center justify-between px-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisiblePayrollSelected}
                aria-label="Select all visible payslips"
                data-sound-handled="true"
                onChange={() =>
                  toggleSelectAll(
                    visiblePayrollIds,
                    allVisiblePayrollSelected,
                    setSelectedPayrollIds,
                  )
                }
                className="bulk-checkbox"
              />
              <span>Select all ({filteredPayroll.length})</span>
            </label>
          </div>
        )}
        {filteredPayroll.map((row) => {
          const isSelected = selectedPayrollSet.has(row.id);
          return (
            <GlassCard
              key={row.id}
              className={`p-4 ${isSelected ? '!bg-[#F3F5F8] !border-[#5A6270]/30' : ''}`}
            >
              <div className="flex items-start gap-3">
                <div className="pt-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`Select payslip for ${row.name}`}
                    data-sound-handled="true"
                    onChange={() => toggleSelection(row.id, setSelectedPayrollIds)}
                    className="bulk-checkbox"
                  />
                </div>
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={() => {
                    playNoticeSound(sound);
                    setSelectedPayslip(row);
                  }}
                  className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <p className="font-semibold text-sm">{row.name}</p>
                    <span className="ml-auto">
                      <StatusBadge status={row.status} />
                    </span>
                  </div>
                  <RowPair label="Department" value={row.dept} />
                  <RowPair label="Gross" value={row.gross} />
                  <RowPair label="Tax" value={row.tax} />
                  <RowPair label="Net" value={<b>{row.net}</b>} />
                </button>
              </div>
            </GlassCard>
          );
        })}
        {!filteredPayroll.length && (
          <GlassCard className="p-6 text-center text-sm text-[var(--muted)]">
            No payslips generated for {metrics.payrollPeriodLabel} yet.
          </GlassCard>
        )}
      </div>
    </div>
  );

  // ===== TAB 4: TRAVEL =====
  const travelView = isInitialDataLoading ? (
    loadingSkeletonView
  ) : (
    <div
      className={
        selectedTravelIds.length > 0
          ? 'space-y-5 sm:space-y-6 pb-24 sm:pb-16'
          : 'space-y-5 sm:space-y-6'
      }
    >
      <AnimatePresence initial={false}>
        {showRequestTravel && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <GlassCard className="p-4 sm:p-6 lg:p-8">
              <h2 className="font-display font-bold mb-4">Request Travel</h2>
              <form
                onSubmit={handleRequestTravel}
                noValidate
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <input
                  required
                  value={travelForm.title}
                  onChange={(ev) => {
                    setTravelForm({ ...travelForm, title: ev.target.value });
                    if (travelFormError) setTravelFormError('');
                  }}
                  placeholder="Trip title (e.g. Berlin Summit)"
                  className="field"
                />
                <input
                  required
                  list="employee-names-list"
                  value={travelForm.who}
                  onChange={(ev) => {
                    setTravelForm({ ...travelForm, who: ev.target.value });
                    if (travelFormError) setTravelFormError('');
                  }}
                  placeholder="Traveler name"
                  className="field"
                />
                <input
                  required
                  value={travelForm.dates}
                  onChange={(ev) => {
                    setTravelForm({ ...travelForm, dates: ev.target.value });
                    if (travelFormError) setTravelFormError('');
                  }}
                  placeholder="Dates (e.g. Dec 02 – Dec 05)"
                  className="field"
                />
                <input
                  type="number"
                  min={0}
                  value={travelForm.costDollars}
                  onChange={(ev) =>
                    setTravelForm({ ...travelForm, costDollars: ev.target.value })
                  }
                  placeholder="Estimated cost ($)"
                  className="field"
                />
                <input
                  value={travelForm.route}
                  onChange={(ev) => setTravelForm({ ...travelForm, route: ev.target.value })}
                  placeholder="Route (e.g. MAD → BER)"
                  className="field"
                />
                <input
                  value={travelForm.notes}
                  onChange={(ev) => setTravelForm({ ...travelForm, notes: ev.target.value })}
                  placeholder="Itinerary notes (optional)"
                  className="field sm:col-span-2"
                />
                <button
                  type="submit"
                  disabled={submittingTravel}
                  aria-busy={submittingTravel}
                  data-sound-handled="true"
                  className="btn-primary !py-3"
                >
                  {submittingTravel ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-block animate-spin">
                        <UiIcon name="loader" size={15} color="white" />
                      </span>
                      Submitting…
                    </span>
                  ) : (
                    'Submit request'
                  )}
                </button>
                {travelFormError && (
                  <p className="sm:col-span-2 lg:col-span-4 text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
                    <UiIcon name="alert" size={14} />
                    <span>{travelFormError}</span>
                  </p>
                )}
              </form>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Travel Status Subtabs & Select All */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['All', 'Pending', 'Approved', 'Rejected'] as StatusFilter[]).map((status) => {
            const count =
              status === 'All'
                ? travelRequests.length
                : travelRequests.filter((t) => t.status === status).length;
            return (
              <button
                key={status}
                type="button"
                data-sound-handled="true"
                onClick={() => {
                  playSwitchSound(sound, true);
                  setTravelFilter(status);
                }}
                className={`chip ${travelFilter === status ? 'chip-active' : ''}`}
              >
                {status} ({count})
              </button>
            );
          })}
        </div>

        {filteredTravel.length > 0 && (
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allVisibleTravelSelected}
              aria-label="Select all visible travel requests"
              data-sound-handled="true"
              onChange={() =>
                toggleSelectAll(
                  visibleTravelIds,
                  allVisibleTravelSelected,
                  setSelectedTravelIds,
                )
              }
              className="bulk-checkbox"
            />
            <span>Select all ({filteredTravel.length})</span>
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {filteredTravel.map((trip) => {
          const isBusy = Boolean(processingIds[trip.id]);
          const isSelected = selectedTravelSet.has(trip.id);
          return (
            <GlassCard
              key={trip.id}
              className={`p-4 sm:p-6 lg:p-8 transition-colors ${
                isSelected ? '!bg-[#F3F5F8] !border-[#5A6270]/30' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="pt-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      aria-label={`Select travel request ${trip.title}`}
                      data-sound-handled="true"
                      onChange={() => toggleSelection(trip.id, setSelectedTravelIds)}
                      className="bulk-checkbox"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display font-bold leading-snug">{trip.title}</h2>
                    <p className="text-sm text-[var(--muted)] mt-1.5">
                      {trip.who} · {trip.dates}
                    </p>
                  </div>
                </div>
                <span className="shrink-0">
                  <StatusBadge status={trip.status} />
                </span>
              </div>
              <div className="flex justify-between items-center mt-5 sm:mt-6">
                <span className="text-sm text-[var(--muted)]">
                  {trip.route ? `Route · ${trip.route}` : 'Estimated Cost'}
                </span>
                <b className="font-display text-xl tabular">{trip.cost}</b>
              </div>
              <div className="flex flex-wrap gap-2 mt-5">
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={() => {
                    playNoticeSound(sound);
                    setEditingTravel(false);
                    setSelectedTravel(trip);
                  }}
                  className="btn-primary !py-2 !px-4 !text-xs !min-h-[40px]"
                >
                  Review
                </button>
                {trip.status === 'Pending' ? (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      data-sound-handled="true"
                      onClick={() => void syncDecisionById(trip.id, trip.who, 'Approved')}
                      className="btn-ghost !py-2 !px-3.5 !text-xs !min-h-[40px]"
                    >
                      {isBusy ? 'Saving…' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      data-sound-handled="true"
                      onClick={() => requestRejectDecision(trip.id, trip.who, 'travel request')}
                      className="btn-danger !py-2 !px-3.5 !text-xs !min-h-[40px]"
                    >
                      Reject
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    data-sound-handled="true"
                    onClick={() => void syncDecisionById(trip.id, trip.who, 'Pending')}
                    className="btn-ghost !py-2 !px-3.5 !text-xs !min-h-[40px]"
                  >
                    <UiIcon name="rotateCcw" size={13} /> Mark Pending
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete ${trip.title}`}
                  data-sound-handled="true"
                  onClick={() => handleDeleteTravel(trip)}
                  className="icon-btn !w-10 !h-10 ml-auto text-[var(--muted)] hover:text-[#374151]"
                >
                  <UiIcon name="trash" size={14} />
                </button>
              </div>
            </GlassCard>
          );
        })}
        {!filteredTravel.length && (
          <GlassCard className="p-6 text-center text-sm text-[var(--muted)] md:col-span-2">
            {search
              ? `No travel requests match “${search}”.`
              : 'No travel requests found for this status filter.'}
          </GlassCard>
        )}
      </div>
    </div>
  );

  // ===== TAB 5: PROFILE =====
  const profileView = sessionUser ? (
    <div className="space-y-5 sm:space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 sm:gap-6">
        <GlassCard className="lg:col-span-2 p-4 sm:p-6 lg:p-8 text-center">
          <span
            className="avatar-glass w-20 h-20 text-xl mx-auto"
            style={{ background: 'linear-gradient(135deg,#8B93A1,#5A6270)' }}
          >
            {sessionUser.initials}
          </span>
          <h2 className="font-display font-bold text-xl mt-4">{sessionUser.name}</h2>
          <p className="text-sm text-[var(--muted)] mt-1">{sessionUser.role}</p>
          <p className="text-xs text-[var(--muted)] mt-0.5">{sessionUser.email}</p>

          <div className="text-left text-sm space-y-4 mt-7">
            <p className="flex justify-between gap-3">
              <span className="text-[var(--muted)]">Location</span>
              <b>{sessionUser.location}</b>
            </p>
            <p className="flex justify-between gap-3">
              <span className="text-[var(--muted)]">Account</span>
              <b>Verified</b>
            </p>
            <p className="flex justify-between gap-3">
              <span className="text-[var(--muted)]">Access</span>
              <b>{sessionUser.isAdmin ? 'Admin' : 'Member'}</b>
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              data-sound-handled="true"
              onClick={() => {
                playNoticeSound(sound);
                setProfileFormError('');
                setProfileForm({
                  name: sessionUser.name,
                  role: sessionUser.role,
                  location: sessionUser.location,
                });
                setProfileModalOpen(true);
              }}
              className="btn-primary w-full"
            >
              <UiIcon name="edit" size={15} color="white" /> Edit profile
            </button>
            <button
              type="button"
              data-sound-handled="true"
              onClick={handleLogout}
              className="btn-ghost w-full"
            >
              <UiIcon name="logOut" size={16} /> Sign out
            </button>
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-3 p-4 sm:p-6 lg:p-8">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg">Settings</h2>
            {savingPrefKey && (
              <span className="text-xs text-[var(--muted)] inline-flex items-center gap-1.5">
                <span className="inline-block animate-spin">
                  <UiIcon name="loader" size={12} />
                </span>
                Saving…
              </span>
            )}
          </div>
          {settingsRows.map((setting) => (
            <div
              key={setting.key}
              className="flex items-center justify-between gap-3 py-4 sm:py-5 border-b border-[#EFEFEF] last:border-0"
            >
              <p className="font-semibold text-sm">{setting.label}</p>
              <div className="flex items-center gap-3">
                <span className="text-sm text-[var(--muted)]">{setting.valueLabel}</span>
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={setting.onToggle}
                  role="switch"
                  aria-checked={setting.checked}
                  aria-label={setting.label}
                  className="water-switch"
                  data-on={setting.checked ? 'true' : 'false'}
                >
                  <span />
                </button>
              </div>
            </div>
          ))}

          <div className="py-4 sm:py-5 border-t border-[#EFEFEF] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-sm">Passkeys</p>
              {isPasskeySupported() && (
                <button
                  type="button"
                  data-sound-handled="true"
                  onClick={() => {
                    playNoticeSound(sound);
                    setPasskeyError('');
                    setPasskeyModalOpen(true);
                  }}
                  className="btn-ghost !text-xs"
                >
                  <UiIcon name="key" size={14} /> Register passkey
                </button>
              )}
            </div>

            {passkeysLoading ? (
              <div className="rounded-2xl bg-[#F7F7F8] px-3.5 py-3 text-xs text-[var(--muted)] flex items-center gap-2">
                <span className="inline-block animate-spin">
                  <UiIcon name="loader" size={14} />
                </span>
                <span>Loading passkeys…</span>
              </div>
            ) : passkeys.length > 0 ? (
              <div className="space-y-2">
                {passkeys.map((pk) => (
                  <div
                    key={pk.id}
                    className="rounded-2xl bg-[#F7F7F8] px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UiIcon name="key" size={15} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{pk.label}</p>
                        <p className="text-[11px] text-[var(--muted)]">
                          Added {new Date(pk.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${pk.label}`}
                      data-sound-handled="true"
                      onClick={() => handleRemovePasskey(pk)}
                      className="icon-btn !w-8 !h-8 text-[var(--muted)] hover:text-[#374151]"
                    >
                      <UiIcon name="trash" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--muted)]">No passkeys registered yet.</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 py-4 sm:py-5 border-t border-[#EFEFEF]">
            <p className="font-semibold text-sm">Email delivery</p>
            <button
              type="button"
              disabled={sendingTestMail}
              aria-busy={sendingTestMail}
              data-sound-handled="true"
              onClick={handleSendTestNotification}
              className="btn-ghost !text-xs"
            >
              {sendingTestMail ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block animate-spin">
                    <UiIcon name="loader" size={14} />
                  </span>
                  Sending…
                </span>
              ) : (
                <>
                  <UiIcon name="send" size={14} /> Send test email
                </>
              )}
            </button>
          </div>
        </GlassCard>
      </div>

      <GlassCard className="p-4 sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-display font-bold text-lg">Recent Activity</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Auth', 'Directory', 'Requests', 'Payroll'] as AuditCategoryFilter[]).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playSwitchSound(sound, true);
                      setAuditFilter(cat);
                    }}
                    className={`chip !min-h-[34px] !py-1 !px-3 !text-[11px] ${
                      auditFilter === cat ? 'chip-active' : ''
                    }`}
                  >
                    {cat}
                  </button>
                ),
              )}
            </div>
            <button
              type="button"
              disabled={workspaceLoading}
              data-sound-handled="true"
              onClick={() => void refreshWorkspace(selectedPeriod)}
              className="btn-ghost !min-h-[34px] !py-1 !px-3 !text-xs"
            >
              <UiIcon name="rotateCcw" size={13} /> Refresh
            </button>
          </div>
        </div>
        <div className="divide-y divide-[#EFEFEF]">
          {filteredAuditLogs.slice(0, 12).map((entry) => (
            <div
              key={entry.id}
              className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium truncate">{entry.summary}</p>
                <p className="text-xs text-[var(--muted)]">{entry.actorName}</p>
              </div>
              <span className="text-xs text-[var(--muted)] shrink-0 tabular">
                {new Date(entry.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
          {!filteredAuditLogs.length && (
            <p className="py-6 text-sm text-center text-[var(--muted)]">
              No activity entries match this filter.
            </p>
          )}
        </div>
      </GlassCard>
    </div>
  ) : null;

  // Determine floating bulk bar state based on active tab
  const activeFloatingBulkBar = (() => {
    if (!sessionUser || isLoginRoute || isLandingRoute) return null;

    if (tab === 1 && selectedEmployeeIds.length > 0) {
      const selectedRows = employees.filter((e) => selectedEmpSet.has(e.id));
      return {
        label: 'Bulk employee actions',
        count: selectedEmployeeIds.length,
        busy: Boolean(bulkProcessing),
        onClear: () => {
          playNoticeSound(sound);
          setSelectedEmployeeIds([]);
        },
        actions: [
          {
            key: 'active',
            label: 'Mark Active',
            icon: 'check' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkProcessing === 'active',
            onClick: () => void handleBulkEmployeeStatus('Active'),
          },
          {
            key: 'on-leave',
            label: 'On Leave',
            icon: 'clock' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkProcessing === 'on-leave',
            onClick: () => void handleBulkEmployeeStatus('On Leave'),
          },
          {
            key: 'export',
            label: 'Export CSV',
            icon: 'download' as UiIconName,
            variant: 'ghost' as const,
            spinning: false,
            onClick: () => exportEmployeesListCsv(selectedRows, 'selected-employees'),
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: 'trash' as UiIconName,
            variant: 'danger' as const,
            spinning: bulkProcessing === 'delete',
            onClick: handleBulkDeleteEmployees,
          },
        ],
      };
    }

    if (tab === 2 && selectedLeaveIds.length > 0) {
      return {
        label: 'Bulk leave actions',
        count: selectedLeaveIds.length,
        busy: Boolean(bulkLeaveProcessing),
        onClear: () => {
          playNoticeSound(sound);
          setSelectedLeaveIds([]);
        },
        actions: [
          {
            key: 'approve',
            label: 'Approve',
            icon: 'check' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkLeaveProcessing === 'Approved',
            onClick: () => void handleBulkLeaveStatus('Approved'),
          },
          {
            key: 'reject',
            label: 'Reject',
            icon: 'close' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkLeaveProcessing === 'Rejected',
            onClick: () => void handleBulkLeaveStatus('Rejected'),
          },
          {
            key: 'pending',
            label: 'Mark Pending',
            icon: 'rotateCcw' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkLeaveProcessing === 'Pending',
            onClick: () => void handleBulkLeaveStatus('Pending'),
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: 'trash' as UiIconName,
            variant: 'danger' as const,
            spinning: bulkLeaveProcessing === 'delete',
            onClick: handleBulkDeleteLeaves,
          },
        ],
      };
    }

    if (tab === 3 && selectedPayrollIds.length > 0) {
      const selectedRows = payrollRows.filter((p) => selectedPayrollSet.has(p.id));
      return {
        label: 'Bulk payroll actions',
        count: selectedPayrollIds.length,
        busy: Boolean(bulkPayrollProcessing),
        onClear: () => {
          playNoticeSound(sound);
          setSelectedPayrollIds([]);
        },
        actions: [
          {
            key: 'paid',
            label: 'Mark Paid',
            icon: 'check' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkPayrollProcessing === 'Paid',
            onClick: () => void handleBulkPayrollStatus('Paid'),
          },
          {
            key: 'processing',
            label: 'Mark Processing',
            icon: 'clock' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkPayrollProcessing === 'Processing',
            onClick: () => void handleBulkPayrollStatus('Processing'),
          },
          {
            key: 'export',
            label: 'Export CSV',
            icon: 'download' as UiIconName,
            variant: 'ghost' as const,
            spinning: false,
            onClick: () => handleExportPayrollCsv(selectedRows, `${selectedPeriod}-selected`),
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: 'trash' as UiIconName,
            variant: 'danger' as const,
            spinning: bulkPayrollProcessing === 'delete',
            onClick: handleBulkDeletePayroll,
          },
        ],
      };
    }

    if (tab === 4 && selectedTravelIds.length > 0) {
      return {
        label: 'Bulk travel actions',
        count: selectedTravelIds.length,
        busy: Boolean(bulkTravelProcessing),
        onClear: () => {
          playNoticeSound(sound);
          setSelectedTravelIds([]);
        },
        actions: [
          {
            key: 'approve',
            label: 'Approve',
            icon: 'check' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkTravelProcessing === 'Approved',
            onClick: () => void handleBulkTravelStatus('Approved'),
          },
          {
            key: 'reject',
            label: 'Reject',
            icon: 'close' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkTravelProcessing === 'Rejected',
            onClick: () => void handleBulkTravelStatus('Rejected'),
          },
          {
            key: 'pending',
            label: 'Mark Pending',
            icon: 'rotateCcw' as UiIconName,
            variant: 'ghost' as const,
            spinning: bulkTravelProcessing === 'Pending',
            onClick: () => void handleBulkTravelStatus('Pending'),
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: 'trash' as UiIconName,
            variant: 'danger' as const,
            spinning: bulkTravelProcessing === 'delete',
            onClick: handleBulkDeleteTravel,
          },
        ],
      };
    }

    return null;
  })();

  if (authChecking && location.pathname !== '/landing') {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <GlassCard className="p-8 text-center space-y-3 max-w-xs w-full">
          <img
            src="/src/assets/images/bolek_hris_logo_gray_1795152689064.jpg"
            alt="Bolek HRIS"
            referrerPolicy="no-referrer"
            width={56}
            height={56}
            className="w-14 h-14 mx-auto rounded-2xl border border-slate-200 object-cover shadow-sm"
          />
          <p className="font-display font-bold text-base">Bolek HRIS</p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div
      data-safe-area-inset-root={true}
      className="min-h-screen text-[var(--ink)] overflow-x-clip relative bg-transparent"
      style={{ paddingTop: 'var(--safe-area-inset-top, 0px)' }}
    >
      {!isLandingRoute && (
        <header
          data-safe-area-sticky-top={true}
          className="sticky z-30 glass-strong !rounded-none !border-x-0 !border-t-0"
          style={{ top: 'var(--safe-area-inset-top, 0px)' }}
        >
          <div className="relative z-[1] mx-auto max-w-[1280px] px-4 sm:px-6 h-[64px] flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              data-sound-handled="true"
              onClick={() => {
                playDropSound(sound);
                navigate('/');
              }}
              className="flex items-center gap-2 shrink-0 min-w-0 bg-transparent border-0 p-0 cursor-pointer text-left"
            >
              <img
                src="/src/assets/images/bolek_hris_logo_gray_1795152689064.jpg"
                alt="Bolek HRIS"
                referrerPolicy="no-referrer"
                width={36}
                height={36}
                className="w-9 h-9 rounded-xl object-cover shrink-0 border border-slate-200 shadow-sm"
              />
              <p className="font-display font-bold text-[16px] sm:text-[17px] tracking-tight truncate">
                Bolek HRIS
              </p>
            </button>

            {sessionUser && !isLoginRoute && (
              <label className="search-pill hidden lg:flex flex-1 max-w-[460px] mx-auto">
                <UiIcon name="search" size={16} color="#5A6270" />
                <input
                  value={search}
                  onChange={(ev) => setSearch(ev.target.value)}
                  placeholder="Search people, requests, trips…"
                  aria-label="Search people"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setSearch('');
                    }}
                    className="w-6 h-6 rounded-full grid place-items-center text-[var(--muted)] hover:text-[var(--ink)] hover:bg-black/5 transition"
                  >
                    <UiIcon name="close" size={14} />
                  </button>
                )}
              </label>
            )}

            {sessionUser && (
              <div className="ml-auto lg:ml-0 flex items-center gap-2">
                {!isLoginRoute && (
                  <button
                    className="icon-btn lg:hidden"
                    type="button"
                    aria-label="Search"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setMobileSearchOpen((v) => !v);
                    }}
                  >
                    <UiIcon name="search" />
                  </button>
                )}

                <div className="relative" ref={bellWrapRef}>
                  <button
                    className="icon-btn relative"
                    type="button"
                    aria-label="Notifications"
                    aria-expanded={notificationsOpen}
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setNotificationsOpen((prev) => !prev);
                    }}
                  >
                    <UiIcon name="bell" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[#5A6270] ring-2 ring-white" />
                    )}
                  </button>

                  <AnimatePresence>
                    {notificationsOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="fixed sm:absolute right-3 sm:right-0 top-[72px] sm:top-[52px] w-[calc(100vw-24px)] sm:w-[360px] glass-strong !bg-white/95 p-4 shadow-xl z-50"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <p className="font-display font-bold text-sm">
                            Notifications {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ''}
                          </p>
                          <div className="flex items-center gap-1.5">
                            {unreadNotifCount > 0 && (
                              <button
                                type="button"
                                disabled={notifActionLoading}
                                data-sound-handled="true"
                                onClick={() => void handleMarkAllNotificationsRead()}
                                className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] transition px-2 py-1 rounded-full"
                              >
                                Mark all read
                              </button>
                            )}
                            {notifications.some((n) => !n.unread) && (
                              <button
                                type="button"
                                disabled={notifActionLoading}
                                data-sound-handled="true"
                                onClick={() => void handleClearReadNotifications()}
                                className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] transition px-2 py-1 rounded-full"
                              >
                                Clear read
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex gap-1.5 mb-2">
                          {(['All', 'Unread'] as NotifFilter[]).map((nf) => (
                            <button
                              key={nf}
                              type="button"
                              data-sound-handled="true"
                              onClick={() => {
                                playSwitchSound(sound, true);
                                setNotifFilter(nf);
                              }}
                              className={`chip !min-h-[30px] !py-1 !px-2.5 !text-[11px] ${
                                notifFilter === nf ? 'chip-active' : ''
                              }`}
                            >
                              {nf}
                            </button>
                          ))}
                        </div>

                        <div className="divide-y divide-[#EFEFEF] max-h-[340px] overflow-y-auto">
                          {visibleNotifications.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              data-sound-handled="true"
                              onClick={async () => {
                                playDropSound(sound);
                                setNotificationsOpen(false);
                                goToTab(item.tabIndex);
                                try {
                                  const payload = await markNotificationReadApi(item.id);
                                  applyBootstrap(payload);
                                } catch (err) {
                                  setNotice(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to update notification.',
                                  );
                                }
                              }}
                              className="w-full text-left py-3 flex items-start gap-2.5 hover:bg-slate-50 rounded-xl px-2 transition"
                            >
                              <span
                                className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                  item.unread ? 'bg-[#5A6270]' : 'bg-[#D1D5DB]'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold truncate">{item.title}</p>
                                <p className="text-[11px] text-[var(--muted)] mt-0.5 leading-snug">
                                  {item.detail}
                                </p>
                              </div>
                              <span className="text-[11px] text-[var(--muted)] shrink-0">
                                {item.time}
                              </span>
                            </button>
                          ))}
                          {!visibleNotifications.length && (
                            <p className="py-5 text-xs text-center text-[var(--muted)]">
                              All caught up.
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  aria-label="Open profile"
                  data-sound-handled="true"
                  onClick={() => {
                    playDropSound(sound);
                    goToTab(5);
                  }}
                  className="avatar-btn"
                >
                  <span
                    className="avatar-glass w-11 h-11 text-xs"
                    style={{ background: 'linear-gradient(135deg,#8B93A1,#5A6270)' }}
                  >
                    {sessionUser.initials}
                  </span>
                </button>
              </div>
            )}
          </div>

          <AnimatePresence initial={false}>
            {sessionUser && mobileSearchOpen && !isLoginRoute && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="overflow-hidden lg:hidden"
              >
                <div className="search-overlay">
                  <label className="search-pill flex-1">
                    <UiIcon name="search" size={16} color="#5A6270" />
                    <input
                      autoFocus
                      value={search}
                      onChange={(ev) => setSearch(ev.target.value)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Escape') {
                          playNoticeSound(sound);
                          setMobileSearchOpen(false);
                        }
                      }}
                      placeholder="Search people, requests, trips…"
                      aria-label="Search people"
                    />
                    {search && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        data-sound-handled="true"
                        onClick={() => {
                          playNoticeSound(sound);
                          setSearch('');
                        }}
                        className="w-6 h-6 rounded-full grid place-items-center text-[var(--muted)]"
                      >
                        <UiIcon name="close" size={14} />
                      </button>
                    )}
                  </label>
                  <button
                    className="icon-btn"
                    type="button"
                    aria-label="Close search"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setMobileSearchOpen(false);
                    }}
                  >
                    <UiIcon name="close" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>
      )}

      {/* Fixed bottom non-scrollable on mobile (<768px), centered top bar on tablet/desktop (>=768px) */}
      {sessionUser && !isLoginRoute && !isLandingRoute && (
        <div className="nav-shell">
          <div className="nav-shell-inner">
            <div className="nav-scroll">
              <NimbusNav
                items={navItems}
                active={tab}
                onChange={(idx) => goToTab(idx)}
                tone={tone}
                compact={compact}
                sound={sound}
              />
            </div>
          </div>
        </div>
      )}

      {isLandingRoute ? (
        <div key={location.pathname} className="view-enter">
          <Routes>
            <Route
              path="/"
              element={
                <LandingPage
                  sound={sound}
                  sessionUser={sessionUser}
                  onNotice={(msg) => setNotice(msg)}
                />
              }
            />
            <Route
              path="/landing"
              element={
                <LandingPage
                  sound={sound}
                  sessionUser={sessionUser}
                  onNotice={(msg) => setNotice(msg)}
                />
              }
            />
          </Routes>
        </div>
      ) : (
        <main className="main-shell relative z-[1] mx-auto max-w-[1280px] px-4 sm:px-6 pt-6 sm:py-8">
          {sessionUser && !isLoginRoute && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end sm:justify-between gap-3 mb-6 sm:mb-8">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="font-display text-[clamp(24px,4vw,32px)] font-bold tracking-tight leading-none">
                  {pageTitle}
                </h1>
                {workspaceLoading && (
                  <span className="inline-block animate-spin text-[var(--muted)]">
                    <UiIcon name="loader" size={16} />
                  </span>
                )}
                {query && (
                  <span className="glass-pill px-3 py-1 text-xs font-semibold text-[var(--muted)] inline-flex items-center gap-2">
                    Filtered: “{search}”
                    <button
                      type="button"
                      aria-label="Clear filter"
                      data-sound-handled="true"
                      onClick={() => {
                        playNoticeSound(sound);
                        setSearch('');
                      }}
                      className="text-[var(--ink)] font-bold"
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {tab === 0 && (
                  <button
                    type="button"
                    disabled={workspaceLoading}
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      void refreshWorkspace(selectedPeriod);
                    }}
                    className="btn-ghost"
                  >
                    <UiIcon name="rotateCcw" size={14} /> Refresh
                  </button>
                )}

                {tab === 1 && (
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setShowAddEmployee((v) => !v);
                    }}
                    className="btn-primary view-primary"
                  >
                    <UiIcon name={showAddEmployee ? 'close' : 'plus'} size={16} color="white" />{' '}
                    {showAddEmployee ? 'Close Form' : 'Add Employee'}
                  </button>
                )}

                {tab === 2 && (
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setShowRequestLeave((v) => !v);
                    }}
                    className="btn-primary view-primary"
                  >
                    <UiIcon name={showRequestLeave ? 'close' : 'plus'} size={16} color="white" />{' '}
                    {showRequestLeave ? 'Close Form' : 'Request Leave'}
                  </button>
                )}

                {tab === 4 && (
                  <button
                    type="button"
                    data-sound-handled="true"
                    onClick={() => {
                      playNoticeSound(sound);
                      setShowRequestTravel((v) => !v);
                    }}
                    className="btn-primary view-primary"
                  >
                    <UiIcon name={showRequestTravel ? 'close' : 'plus'} size={16} color="white" />{' '}
                    {showRequestTravel ? 'Close Form' : 'Request Travel'}
                  </button>
                )}
              </div>
            </div>
          )}

          {sessionUser && !isLoginRoute && workspaceError && (
            <div className="mb-5 rounded-2xl bg-[#F3F4F6] border border-[#D1D5DB] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#374151]">
              <div className="flex items-center gap-2.5">
                <UiIcon name="alert" size={16} />
                <span>{workspaceError}</span>
              </div>
              <button
                type="button"
                disabled={workspaceLoading}
                data-sound-handled="true"
                onClick={() => void refreshWorkspace(selectedPeriod)}
                className="btn-ghost !min-h-[36px] !py-1.5 !px-3.5 !text-xs"
              >
                <UiIcon name="rotateCcw" size={13} /> Retry
              </button>
            </div>
          )}

          <div key={location.pathname} className="view-enter">
            <Routes>
              <Route
                path="/login"
                element={
                  sessionUser ? (
                    <Navigate
                      to={(() => {
                        const from = (location.state as { from?: string } | null)?.from;
                        return typeof from === 'string' && from.startsWith('/') && from !== '/login'
                          ? from
                          : '/';
                      })()}
                      replace
                    />
                  ) : (
                    <LoginPage
                      sound={sound}
                      onAuthenticated={(user) => {
                        if (!user) return;
                        setSessionUser(user);
                        const safeName = user?.name ?? '';
                        if (safeName) {
                          setLeaveForm((prev) => ({ ...prev, name: prev?.name || safeName }));
                          setTravelForm((prev) => ({ ...prev, who: prev?.who || safeName }));
                        }
                      }}
                      onNotice={(msg) => setNotice(msg)}
                    />
                  )
                }
              />
              {sessionUser ? (
                <>
                  <Route path="/" element={dashboardView} />
                  <Route path="/dashboard" element={dashboardView} />
                  <Route path="/employees" element={employeesView} />
                  <Route path="/leave" element={leaveView} />
                  <Route path="/payroll" element={payrollView} />
                  <Route path="/travel" element={travelView} />
                  <Route path="/profile" element={profileView} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </>
              ) : (
                <>
                  <Route
                    path="/dashboard"
                    element={<Navigate to="/login" replace state={{ from: location.pathname }} />}
                  />
                  <Route
                    path="/employees"
                    element={<Navigate to="/login" replace state={{ from: location.pathname }} />}
                  />
                  <Route
                    path="/leave"
                    element={<Navigate to="/login" replace state={{ from: location.pathname }} />}
                  />
                  <Route
                    path="/payroll"
                    element={<Navigate to="/login" replace state={{ from: location.pathname }} />}
                  />
                  <Route
                    path="/travel"
                    element={<Navigate to="/login" replace state={{ from: location.pathname }} />}
                  />
                  <Route
                    path="/profile"
                    element={<Navigate to="/login" replace state={{ from: location.pathname }} />}
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </>
              )}
            </Routes>
          </div>
        </main>
      )}

      {/* Floating Bulk Action Bar (Employees / Leave / Payroll / Travel) */}
      <AnimatePresence>
        {activeFloatingBulkBar && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="floating-action-bar fixed left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 flex justify-center pointer-events-none"
          >
            <div
              role="region"
              aria-label={activeFloatingBulkBar.label}
              className="pointer-events-auto glass-strong !bg-white/95 border border-[#D1D5DB] shadow-xl rounded-2xl sm:rounded-full px-3.5 py-2.5 sm:px-4 sm:py-2 flex flex-wrap items-center justify-between sm:justify-center gap-2 sm:gap-2.5 max-w-[calc(100vw-24px)]"
            >
              <div className="flex items-center gap-2 pr-1">
                <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-[#5A6270] text-white text-xs font-bold tabular">
                  {activeFloatingBulkBar.count}
                </span>
                <span className="text-xs font-semibold text-[#374151] whitespace-nowrap">
                  selected
                </span>
                <button
                  type="button"
                  aria-label="Clear selection"
                  disabled={activeFloatingBulkBar.busy}
                  data-sound-handled="true"
                  onClick={activeFloatingBulkBar.onClear}
                  className="w-6 h-6 rounded-full grid place-items-center text-[var(--muted)] hover:text-[#374151] hover:bg-black/5 transition"
                >
                  <UiIcon name="close" size={13} />
                </button>
              </div>

              <span className="hidden sm:block w-px h-5 bg-[#E4E7EC]" aria-hidden="true" />

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {activeFloatingBulkBar.actions.map((act) => (
                  <button
                    key={act.key}
                    type="button"
                    disabled={activeFloatingBulkBar.busy}
                    aria-busy={act.spinning}
                    data-sound-handled="true"
                    onClick={act.onClick}
                    className={`${
                      act.variant === 'danger' ? 'btn-danger' : 'btn-ghost'
                    } flex-1 sm:flex-initial !min-h-[36px] !py-1.5 !px-3.5 !text-xs whitespace-nowrap`}
                  >
                    {act.spinning ? (
                      <span className="inline-block animate-spin">
                        <UiIcon name="loader" size={13} />
                      </span>
                    ) : (
                      <UiIcon name={act.icon} size={13} />
                    )}
                    <span>{act.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating spring toast pill */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="toast-shell fixed left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-40 flex justify-center pointer-events-none"
          >
            <div
              role="status"
              className="pointer-events-auto glass-pill px-4 py-2.5 text-xs font-semibold text-[#374151] flex items-center gap-2.5 max-w-md shadow-xl"
            >
              <UiIcon name="checkCircle" size={15} />
              <span>{notice}</span>
              <button
                type="button"
                aria-label="Dismiss notice"
                data-sound-handled="true"
                onClick={() => {
                  playNoticeSound(sound);
                  setNotice('');
                }}
                className="w-5 h-5 rounded-full grid place-items-center text-[var(--muted)] hover:text-[#374151]"
              >
                <UiIcon name="close" size={12} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Employee Detail & Edit Modal */}
      <GlassModal
        open={Boolean(selectedEmployee)}
        title={
          editingEmployee
            ? `Edit ${selectedEmployee?.name ?? 'Employee'}`
            : (selectedEmployee?.name ?? 'Employee')
        }
        onClose={() => {
          if (savingEmployeeEdit || togglingEmployeeStatus) return;
          playNoticeSound(sound);
          setEditingEmployee(false);
          setSelectedEmployee(null);
        }}
      >
        {selectedEmployee && !editingEmployee && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <Avatar
                initials={selectedEmployee.initials}
                color={selectedEmployee.color}
                size="w-14 h-14 text-base"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-base truncate">{selectedEmployee.role}</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">{selectedEmployee.email}</p>
              </div>
              <StatusBadge status={selectedEmployee.status} />
            </div>

            <div className="rounded-2xl bg-[#F7F7F8] p-4 space-y-1">
              <RowPair label="Department" value={selectedEmployee.dept} />
              <RowPair label="Location" value={selectedEmployee.location} />
              <RowPair
                label="Monthly Gross"
                value={`$${selectedEmployee.salaryGross.toLocaleString('en-US')}`}
              />
              <RowPair label="Hire Date" value={selectedEmployee.hireDate} />
              <RowPair label="Status" value={selectedEmployee.status} />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={togglingEmployeeStatus}
                aria-busy={togglingEmployeeStatus}
                data-sound-handled="true"
                onClick={() => void handleToggleEmployeeStatus(selectedEmployee)}
                className="btn-primary flex-1"
              >
                {togglingEmployeeStatus
                  ? 'Updating…'
                  : `Mark as ${selectedEmployee.status === 'Active' ? 'On Leave' : 'Active'}`}
              </button>
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => startEditEmployee(selectedEmployee)}
                className="btn-ghost"
              >
                <UiIcon name="edit" size={14} /> Edit
              </button>
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => handleRemoveEmployee(selectedEmployee)}
                className="btn-danger"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {selectedEmployee && editingEmployee && (
          <form onSubmit={handleSaveEmployeeEdit} noValidate className="space-y-3">
            <input
              required
              value={employeeEditForm.name}
              onChange={(ev) => setEmployeeEditForm({ ...employeeEditForm, name: ev.target.value })}
              placeholder="Full name"
              className="field"
            />
            <input
              type="email"
              required
              value={employeeEditForm.email}
              onChange={(ev) =>
                setEmployeeEditForm({ ...employeeEditForm, email: ev.target.value })
              }
              placeholder="Work email"
              className="field"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={employeeEditForm.role}
                onChange={(ev) =>
                  setEmployeeEditForm({ ...employeeEditForm, role: ev.target.value })
                }
                placeholder="Role"
                className="field"
              />
              <select
                value={employeeEditForm.dept}
                onChange={(ev) =>
                  setEmployeeEditForm({
                    ...employeeEditForm,
                    dept: ev.target.value as Department,
                  })
                }
                className="field"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={employeeEditForm.location}
                onChange={(ev) =>
                  setEmployeeEditForm({ ...employeeEditForm, location: ev.target.value })
                }
                placeholder="Location"
                className="field"
              />
              <input
                type="number"
                min={0}
                value={employeeEditForm.salaryGross}
                onChange={(ev) =>
                  setEmployeeEditForm({ ...employeeEditForm, salaryGross: ev.target.value })
                }
                placeholder="Monthly gross"
                className="field"
              />
              <input
                type="date"
                value={employeeEditForm.hireDate}
                onChange={(ev) =>
                  setEmployeeEditForm({ ...employeeEditForm, hireDate: ev.target.value })
                }
                className="field"
              />
            </div>

            {employeeEditError && (
              <p className="text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
                <UiIcon name="alert" size={14} />
                <span>{employeeEditError}</span>
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                disabled={savingEmployeeEdit}
                data-sound-handled="true"
                onClick={() => setEditingEmployee(false)}
                className="btn-ghost flex-1"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEmployeeEdit}
                aria-busy={savingEmployeeEdit}
                data-sound-handled="true"
                className="btn-primary flex-1"
              >
                {savingEmployeeEdit ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        )}
      </GlassModal>

      {/* Leave Detail Modal */}
      <GlassModal
        open={Boolean(selectedLeave)}
        title={selectedLeave ? `${selectedLeave.name} · Leave` : 'Leave Request'}
        onClose={() => {
          if (processingIds[selectedLeave?.id ?? '']) return;
          playNoticeSound(sound);
          setSelectedLeave(null);
        }}
      >
        {selectedLeave && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm">{selectedLeave.type} Leave</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">{selectedLeave.dates}</p>
              </div>
              <StatusBadge status={selectedLeave.status} />
            </div>

            <div className="rounded-2xl bg-[#F7F7F8] p-4 space-y-1">
              <RowPair label="Employee" value={selectedLeave.name} />
              <RowPair label="Duration" value={selectedLeave.days} />
              <RowPair label="Dates" value={selectedLeave.dates} />
              {selectedLeave.reviewedBy && (
                <RowPair label="Reviewed by" value={selectedLeave.reviewedBy} />
              )}
            </div>

            {selectedLeave.reason && (
              <p className="text-sm text-[var(--muted)] leading-relaxed">{selectedLeave.reason}</p>
            )}

            <div className="flex flex-wrap gap-2.5">
              {selectedLeave.status !== 'Approved' && (
                <button
                  type="button"
                  disabled={Boolean(processingIds[selectedLeave.id])}
                  data-sound-handled="true"
                  onClick={() => void syncDecisionById(selectedLeave.id, selectedLeave.name, 'Approved')}
                  className="btn-primary flex-1"
                >
                  Approve
                </button>
              )}
              {selectedLeave.status !== 'Rejected' && (
                <button
                  type="button"
                  disabled={Boolean(processingIds[selectedLeave.id])}
                  data-sound-handled="true"
                  onClick={() =>
                    requestRejectDecision(selectedLeave.id, selectedLeave.name, 'leave request')
                  }
                  className="btn-danger flex-1"
                >
                  Reject
                </button>
              )}
              {selectedLeave.status !== 'Pending' && (
                <button
                  type="button"
                  disabled={Boolean(processingIds[selectedLeave.id])}
                  data-sound-handled="true"
                  onClick={() => void syncDecisionById(selectedLeave.id, selectedLeave.name, 'Pending')}
                  className="btn-ghost flex-1"
                >
                  <UiIcon name="rotateCcw" size={14} /> Mark Pending
                </button>
              )}
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => handleDeleteLeave(selectedLeave)}
                className="btn-danger"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </GlassModal>

      {/* Travel Review & Edit Modal */}
      <GlassModal
        open={Boolean(selectedTravel)}
        title={editingTravel ? 'Edit Travel Request' : (selectedTravel?.title ?? 'Travel Request')}
        onClose={() => {
          if (savingTravelEdit || processingIds[selectedTravel?.id ?? '']) return;
          playNoticeSound(sound);
          setEditingTravel(false);
          setSelectedTravel(null);
        }}
      >
        {selectedTravel && !editingTravel && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm">{selectedTravel.who}</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">{selectedTravel.dates}</p>
              </div>
              <StatusBadge status={selectedTravel.status} />
            </div>

            <div className="rounded-2xl bg-[#F7F7F8] p-4 space-y-1">
              <RowPair label="Route" value={selectedTravel.route ?? 'Direct'} />
              <RowPair label="Estimated cost" value={selectedTravel.cost} />
              <RowPair label="Dates" value={selectedTravel.dates} />
              {selectedTravel.reviewedBy && (
                <RowPair label="Reviewed by" value={selectedTravel.reviewedBy} />
              )}
            </div>

            {selectedTravel.notes && (
              <p className="text-sm text-[var(--muted)] leading-relaxed">{selectedTravel.notes}</p>
            )}

            <div className="flex flex-wrap gap-2.5">
              {selectedTravel.status === 'Pending' ? (
                <>
                  <button
                    type="button"
                    disabled={Boolean(processingIds[selectedTravel.id])}
                    data-sound-handled="true"
                    onClick={() =>
                      void syncDecisionById(selectedTravel.id, selectedTravel.who, 'Approved')
                    }
                    className="btn-primary flex-1"
                  >
                    Approve Trip
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(processingIds[selectedTravel.id])}
                    data-sound-handled="true"
                    onClick={() =>
                      requestRejectDecision(selectedTravel.id, selectedTravel.who, 'travel request')
                    }
                    className="btn-danger flex-1"
                  >
                    Decline
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(processingIds[selectedTravel.id])}
                  data-sound-handled="true"
                  onClick={() =>
                    void syncDecisionById(selectedTravel.id, selectedTravel.who, 'Pending')
                  }
                  className="btn-ghost flex-1"
                >
                  <UiIcon name="rotateCcw" size={14} /> Mark Pending
                </button>
              )}
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => startEditTravel(selectedTravel)}
                className="btn-ghost"
              >
                <UiIcon name="edit" size={14} /> Edit
              </button>
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => handleDeleteTravel(selectedTravel)}
                className="btn-danger"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {selectedTravel && editingTravel && (
          <form onSubmit={handleSaveTravelEdit} noValidate className="space-y-3">
            <input
              required
              value={travelEditForm.title}
              onChange={(ev) => setTravelEditForm({ ...travelEditForm, title: ev.target.value })}
              placeholder="Trip title"
              className="field"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                list="employee-names-list"
                value={travelEditForm.who}
                onChange={(ev) => setTravelEditForm({ ...travelEditForm, who: ev.target.value })}
                placeholder="Traveler name"
                className="field"
              />
              <input
                required
                value={travelEditForm.dates}
                onChange={(ev) => setTravelEditForm({ ...travelEditForm, dates: ev.target.value })}
                placeholder="Dates"
                className="field"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={travelEditForm.route}
                onChange={(ev) => setTravelEditForm({ ...travelEditForm, route: ev.target.value })}
                placeholder="Route"
                className="field"
              />
              <input
                type="number"
                min={0}
                value={travelEditForm.costDollars}
                onChange={(ev) =>
                  setTravelEditForm({ ...travelEditForm, costDollars: ev.target.value })
                }
                placeholder="Cost ($)"
                className="field"
              />
            </div>
            <input
              value={travelEditForm.notes}
              onChange={(ev) => setTravelEditForm({ ...travelEditForm, notes: ev.target.value })}
              placeholder="Itinerary notes"
              className="field"
            />

            {travelEditError && (
              <p className="text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
                <UiIcon name="alert" size={14} />
                <span>{travelEditError}</span>
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                disabled={savingTravelEdit}
                data-sound-handled="true"
                onClick={() => setEditingTravel(false)}
                className="btn-ghost flex-1"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTravelEdit}
                aria-busy={savingTravelEdit}
                data-sound-handled="true"
                className="btn-primary flex-1"
              >
                {savingTravelEdit ? 'Saving…' : 'Save trip'}
              </button>
            </div>
          </form>
        )}
      </GlassModal>

      {/* Payslip Detail Modal */}
      <GlassModal
        open={Boolean(selectedPayslip)}
        title={selectedPayslip ? `${selectedPayslip.name} · Payslip` : 'Payslip'}
        onClose={() => {
          if (togglingPayslipStatus) return;
          playNoticeSound(sound);
          setSelectedPayslip(null);
        }}
      >
        {selectedPayslip && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{selectedPayslip.dept}</p>
                <p className="text-xs text-[var(--muted)]">Pay period: {selectedPayslip.period}</p>
              </div>
              <StatusBadge status={selectedPayslip.status} />
            </div>

            <div className="rounded-2xl bg-[#F7F7F8] p-4 space-y-1">
              <RowPair label="Gross Pay" value={selectedPayslip.gross} />
              <RowPair label="Withholding Tax" value={selectedPayslip.tax} />
              <RowPair label="Net Disbursement" value={<b>{selectedPayslip.net}</b>} />
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => handleDownloadPayslip(selectedPayslip)}
                className="btn-primary flex-1"
              >
                <UiIcon name="download" size={16} color="white" /> Download
              </button>
              <button
                type="button"
                disabled={togglingPayslipStatus}
                data-sound-handled="true"
                onClick={() => void handleTogglePayslipStatus(selectedPayslip)}
                className="btn-ghost flex-1"
              >
                {togglingPayslipStatus
                  ? 'Updating…'
                  : `Mark ${selectedPayslip.status === 'Paid' ? 'Processing' : 'Paid'}`}
              </button>
              <button
                type="button"
                data-sound-handled="true"
                onClick={() => handleDeletePayslip(selectedPayslip)}
                className="btn-danger"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </GlassModal>

      {/* Edit Profile Modal */}
      <GlassModal
        open={profileModalOpen}
        title="Edit Profile"
        onClose={() => {
          if (savingProfile) return;
          playNoticeSound(sound);
          setProfileModalOpen(false);
        }}
      >
        <form onSubmit={handleSaveProfile} noValidate className="space-y-3.5">
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Display name
            <input
              required
              value={profileForm.name}
              onChange={(ev) => setProfileForm({ ...profileForm, name: ev.target.value })}
              className="field mt-1.5"
            />
          </label>
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Role
            <input
              value={profileForm.role}
              onChange={(ev) => setProfileForm({ ...profileForm, role: ev.target.value })}
              className="field mt-1.5"
            />
          </label>
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Location
            <input
              value={profileForm.location}
              onChange={(ev) => setProfileForm({ ...profileForm, location: ev.target.value })}
              className="field mt-1.5"
            />
          </label>

          {profileFormError && (
            <p className="text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
              <UiIcon name="alert" size={14} />
              <span>{profileFormError}</span>
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={savingProfile}
              data-sound-handled="true"
              onClick={() => setProfileModalOpen(false)}
              className="btn-ghost flex-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProfile}
              aria-busy={savingProfile}
              data-sound-handled="true"
              className="btn-primary flex-1"
            >
              {savingProfile ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </GlassModal>

      {/* Passkey Registration Modal */}
      <GlassModal
        open={passkeyModalOpen}
        title="Register Passkey"
        onClose={() => {
          if (registeringPasskey) return;
          playNoticeSound(sound);
          setPasskeyModalOpen(false);
        }}
      >
        <form onSubmit={handleRegisterPasskey} noValidate className="space-y-4">
          <div className="flex items-center gap-4">
            <img
              src="/assets/gifs/bolek-passkey.gif"
              alt=""
              width={52}
              height={52}
              className="w-[52px] h-[52px] rounded-2xl bg-[#F7F7F8] border border-[#E8E8EA] p-1 shrink-0 object-contain"
            />
            <p className="text-sm text-[#4B5563]">
              Add a passkey for {sessionUser?.email ?? 'your account'}.
            </p>
          </div>

          <label className="block text-xs font-semibold text-[var(--muted)]">
            Device label
            <input
              required
              value={passkeyLabel}
              onChange={(ev) => setPasskeyLabel(ev.target.value)}
              placeholder="Work Laptop"
              className="field mt-1.5"
            />
          </label>

          {passkeyError && (
            <p className="text-xs rounded-xl bg-[#F3F4F6] border border-[#D1D5DB] px-3 py-2 text-[#374151] flex items-center gap-2">
              <UiIcon name="alert" size={14} />
              <span>{passkeyError}</span>
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={registeringPasskey}
              data-sound-handled="true"
              onClick={() => setPasskeyModalOpen(false)}
              className="btn-ghost flex-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={registeringPasskey}
              aria-busy={registeringPasskey}
              data-sound-handled="true"
              className="btn-primary flex-1"
            >
              {registeringPasskey ? (
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block animate-spin">
                    <UiIcon name="loader" size={15} color="white" />
                  </span>
                  Registering…
                </span>
              ) : (
                <>
                  <UiIcon name="key" size={15} color="white" /> Continue
                </>
              )}
            </button>
          </div>
        </form>
      </GlassModal>

      {/* Action Confirmation Modal (with typed DELETE protection for destructive actions) */}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? 'Confirm action'}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone ?? 'primary'}
        gifSrc={confirmState?.gifSrc ?? '/assets/gifs/bolek-confirm.gif'}
        requireConfirmationText={confirmState?.requireConfirmationText}
        loading={confirmLoading}
        error={confirmError}
        onCancel={() => {
          if (confirmLoading) return;
          playNoticeSound(sound);
          setConfirmError('');
          setConfirmState(null);
        }}
        onConfirm={async () => {
          if (!confirmState) return;
          setConfirmLoading(true);
          setConfirmError('');
          try {
            await confirmState.onConfirm();
            setConfirmState(null);
          } catch (err) {
            playRejectSound(sound);
            const msg = err instanceof Error ? err.message : 'Unable to complete action.';
            setConfirmError(msg);
            setNotice(msg);
          } finally {
            setConfirmLoading(false);
          }
        }}
      />
      {sessionUser && !isLoginRoute && !isLandingRoute && <AssistantChat />}
    </div>
  );
}
