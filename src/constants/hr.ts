import type { Department, DeptFilter } from '../types/hr';

export const VIEW_TITLES = [
  'Dashboard',
  'Employees',
  'Leave',
  'Payroll',
  'Travel',
  'Profile',
] as const;

export const DEPARTMENTS: Department[] = ['Engineering', 'Design', 'Sales', 'HR', 'Ops'];
export const DEPT_FILTERS: DeptFilter[] = ['All', ...DEPARTMENTS];
