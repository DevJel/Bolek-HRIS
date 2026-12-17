import type { ReactNode } from 'react';
import type { StatusValue } from '../types/hr';

export function GlassCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`glass-card ${className}`}>{children}</section>;
}

const STATUS_STYLE_MAP: Record<StatusValue, [string, string, string]> = {
  Active: ['#FFFFFF', '#5A6270', '#FFFFFF'],
  'On Leave': ['#374151', '#E5E7EB', '#6B7280'],
  Pending: ['#374151', '#F3F4F6', '#9CA3AF'],
  Approved: ['#374151', '#ECEFF3', '#5A6270'],
  Rejected: ['#4B5563', '#FFFFFF', '#6B7280'],
  Paid: ['#374151', '#ECEFF3', '#5A6270'],
  Processing: ['#374151', '#F3F4F6', '#6B7280'],
};

export function StatusBadge({ status }: { status: StatusValue }) {
  const [color, background, dot] = STATUS_STYLE_MAP[status] || [
    '#374151',
    '#F3F4F6',
    '#6B7280',
  ];

  return (
    <span className="badge-pill" style={{ color, background }}>
      <i style={{ background: dot }} />
      {status}
    </span>
  );
}

export function Avatar({
  initials,
  color,
  size = 'w-9 h-9 text-xs',
}: {
  initials: string;
  color: string;
  size?: string;
}) {
  return (
    <span
      className={`avatar-glass ${size}`}
      style={{ background: `linear-gradient(135deg, ${color}, #6B7280)` }}
    >
      {initials}
    </span>
  );
}

export function RowPair({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <p className="row-pair">
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}
