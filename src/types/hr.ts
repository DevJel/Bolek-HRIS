import type { ReactNode } from 'react';

export type Department = 'Engineering' | 'Design' | 'Sales' | 'HR' | 'Ops';
export type DeptFilter = 'All' | Department;

export type EmployeeStatus = 'Active' | 'On Leave';
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';
export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected';
export type PayrollStatus = 'Paid' | 'Processing';
export type TravelStatus = 'Pending' | 'Approved' | 'Rejected';

export type StatusValue =
  | EmployeeStatus
  | ApprovalStatus
  | LeaveStatus
  | PayrollStatus
  | TravelStatus;

export type NavTone = 'light' | 'dark';
export type IconFx = 'none' | 'pop' | 'plane' | 'drop' | 'spin' | 'glow' | 'wave';

export interface NavItem {
  label: string;
  icon?: ReactNode;
  fx?: IconFx;
  href?: string;
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  role: string;
  dept: Department;
  status: EmployeeStatus;
  location: string;
  initials: string;
  color: string;
  hireDate: string;
  salaryGross: number;
  taxRate: number;
}

export interface ApprovalItem {
  id: string;
  name: string;
  type: string;
  dates: string;
  status: ApprovalStatus;
  initials: string;
  category: 'leave' | 'travel' | 'expense';
}

export interface LeaveRequest {
  id: string;
  name: string;
  type: 'Annual' | 'Sick' | 'Casual';
  dates: string;
  days: string;
  daysCount: number;
  status: LeaveStatus;
  reason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface PayrollEntry {
  id: string;
  period: string;
  name: string;
  dept: Department;
  gross: string;
  tax: string;
  net: string;
  status: PayrollStatus;
}

export interface TravelRequest {
  id: string;
  title: string;
  who: string;
  dates: string;
  cost: string;
  status: TravelStatus;
  route?: string;
  notes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface AttendancePoint {
  d: string;
  v: number;
}

export interface DepartmentShare {
  name: Department;
  value: number;
  count: number;
  color: string;
}

export interface PayrollTrendPoint {
  m: string;
  v: number;
}

export interface CelebrationItem {
  id: string;
  name: string;
  date: string;
  initials: string;
  color: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  tabIndex: number;
  unread: boolean;
}

export interface AuditLogItem {
  id: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface UserPreferences {
  tone: NavTone;
  compact: boolean;
  sound: boolean;
  emailAlerts: boolean;
}

export interface HrMetrics {
  totalHeadcount: number;
  activeHeadcount: number;
  presentRate: string;
  pendingCount: number;
  payrollPeriod: string;
  payrollPeriodLabel: string;
  availablePayrollPeriods: string[];
  payrollTotalCents: number;
  payrollFormatted: string;
  attendanceSeries: AttendancePoint[];
  departmentSeries: DepartmentShare[];
  payrollTrendSeries: PayrollTrendPoint[];
  celebrations: CelebrationItem[];
  leaveBalances: {
    annual: number;
    sick: number;
    casual: number;
  };
}

export interface HrBootstrapPayload {
  employees: Employee[];
  approvals: ApprovalItem[];
  leaves: LeaveRequest[];
  payrollRows: PayrollEntry[];
  travelRequests: TravelRequest[];
  notifications: NotificationItem[];
  auditLogs: AuditLogItem[];
  preferences: UserPreferences;
  metrics: HrMetrics;
}
