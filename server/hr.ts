import crypto from 'node:crypto';
import type { Express, Response } from 'express';
import { buildAndIssueSession, requireAuth, type AuthenticatedRequest } from './auth.ts';
import {
  addAuditLog,
  addNotification,
  computeInitials,
  db,
  formatCompactCurrency,
  formatCurrency,
  formatRelativeTime,
  recordDailyAttendanceSnapshot,
  type DbApproval,
  type DbAuditLog,
  type DbEmployee,
  type DbLeaveRequest,
  type DbNotification,
  type DbPayrollEntry,
  type DbTravelRequest,
  type DbUserPreferences,
  type Department,
  type EmployeeStatus,
} from './db.ts';
import { buildNotificationEmail, dispatchEmail } from './mailer.ts';

const VALID_DEPTS: readonly Department[] = ['Engineering', 'Design', 'Sales', 'HR', 'Ops'];
const DEPT_COLORS: Record<Department, string> = {
  Engineering: '#4B5563',
  Sales: '#6B7280',
  HR: '#87909E',
  Design: '#A4ACB8',
  Ops: '#CBD0D8',
};

function currentIsoPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

function formatPeriodLabel(period: string): string {
  const [yr, mo] = period.split('-').map((n) => Number.parseInt(n, 10));
  if (!yr || !mo) return period;
  return new Date(Date.UTC(yr, mo - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function normalizeDept(raw: unknown): Department {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return (VALID_DEPTS.find((d) => d.toLowerCase() === s.toLowerCase()) ?? 'Engineering') as Department;
}

function mapEmployeeRow(r: Record<string, unknown>): DbEmployee {
  return {
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    role: String(r.role),
    dept: normalizeDept(r.dept),
    status: String(r.status) === 'On Leave' ? 'On Leave' : 'Active',
    location: String(r.location),
    initials: String(r.initials),
    color: String(r.color),
    hireDate: String(r.hire_date),
    salaryGross: Number(r.salary_gross),
    taxRate: Number(r.tax_rate),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function getPreferencesForUser(email: string): DbUserPreferences {
  const row = db
    .prepare('SELECT * FROM user_preferences WHERE email = ?')
    .get(email.toLowerCase()) as Record<string, unknown> | undefined;
  if (!row) {
    return { tone: 'light', compact: false, sound: true, emailAlerts: true };
  }
  return {
    tone: String(row.tone) === 'dark' ? 'dark' : 'light',
    compact: Number(row.compact) === 1,
    sound: Number(row.sound) !== 0,
    emailAlerts: Number(row.email_alerts) !== 0,
  };
}

function shouldSendEmailAlerts(email: string): boolean {
  return getPreferencesForUser(email).emailAlerts;
}

function buildBootstrapPayload(actorEmail: string, requestedPeriod?: string) {
  const empRows = (
    db.prepare('SELECT * FROM employees ORDER BY created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map(mapEmployeeRow);

  const approvalRows: DbApproval[] = (
    db.prepare('SELECT * FROM approvals ORDER BY created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    refType: String(r.ref_type) as DbApproval['refType'],
    refId: String(r.ref_id),
    name: String(r.name),
    type: String(r.type),
    dates: String(r.dates),
    status: String(r.status) as DbApproval['status'],
    initials: String(r.initials),
    category: String(r.category) as DbApproval['category'],
    createdAt: String(r.created_at),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
  }));

  const leaveRows: DbLeaveRequest[] = (
    db.prepare('SELECT * FROM leave_requests ORDER BY created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    employeeId: r.employee_id ? String(r.employee_id) : undefined,
    name: String(r.employee_name),
    type: String(r.type) as DbLeaveRequest['type'],
    dates: String(r.dates),
    days: String(r.days),
    daysCount: Number(r.days_count),
    status: String(r.status) as DbLeaveRequest['status'],
    reason: r.reason ? String(r.reason) : undefined,
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    createdAt: String(r.created_at),
  }));

  const travelRows: DbTravelRequest[] = (
    db.prepare('SELECT * FROM travel_requests ORDER BY created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    employeeId: r.employee_id ? String(r.employee_id) : undefined,
    title: String(r.title),
    who: String(r.who),
    dates: String(r.dates),
    cost: String(r.cost),
    costCents: Number(r.cost_cents),
    route: r.route ? String(r.route) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    status: String(r.status) as DbTravelRequest['status'],
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    createdAt: String(r.created_at),
  }));

  const period =
    requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod)
      ? requestedPeriod
      : currentIsoPeriod();
  const periodRows = db
    .prepare('SELECT DISTINCT period FROM payroll_entries ORDER BY period DESC')
    .all() as Array<{ period: string }>;
  const availablePayrollPeriods = Array.from(
    new Set([currentIsoPeriod(), period, ...periodRows.map((p) => String(p.period))]),
  ).sort((a, b) => b.localeCompare(a));

  const payrollRows: DbPayrollEntry[] = (
    db
      .prepare('SELECT * FROM payroll_entries WHERE period = ? ORDER BY name ASC')
      .all(period) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    employeeId: r.employee_id ? String(r.employee_id) : undefined,
    period: String(r.period),
    name: String(r.name),
    dept: normalizeDept(r.dept),
    grossCents: Number(r.gross_cents),
    taxCents: Number(r.tax_cents),
    netCents: Number(r.net_cents),
    gross: String(r.gross),
    tax: String(r.tax),
    net: String(r.net),
    status: String(r.status) as DbPayrollEntry['status'],
    paidAt: r.paid_at ? String(r.paid_at) : undefined,
    createdAt: String(r.created_at),
  }));

  const notificationRows: DbNotification[] = (
    db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 25').all() as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    detail: String(r.detail),
    time: formatRelativeTime(String(r.created_at)),
    tabIndex: Number(r.tab_index),
    unread: Number(r.unread) === 1,
    createdAt: String(r.created_at),
  }));

  const auditRows: DbAuditLog[] = (
    db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 20').all() as Array<
      Record<string, unknown>
    >
  ).map((r) => ({
    id: String(r.id),
    actorEmail: String(r.actor_email),
    actorName: String(r.actor_name),
    action: String(r.action),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    summary: String(r.summary),
    createdAt: String(r.created_at),
  }));

  // Compute dynamic KPIs & charts strictly from real DB records
  const totalHeadcount = empRows.length;
  const activeHeadcount = empRows.filter((e) => e.status === 'Active').length;
  const presentPct = totalHeadcount > 0 ? Math.round((activeHeadcount / totalHeadcount) * 1000) / 10 : 0;
  const pendingCount = approvalRows.filter((a) => a.status === 'Pending').length;

  const currentPeriodNetCents = payrollRows.reduce((sum, row) => sum + row.netCents, 0);
  const estimatedActiveNetCents = empRows.reduce(
    (sum, emp) => sum + Math.round(emp.salaryGross * 100 * (1 - emp.taxRate)),
    0,
  );
  const effectivePayrollCents =
    currentPeriodNetCents > 0 ? currentPeriodNetCents : estimatedActiveNetCents;

  // Attendance series: last 7 logged days from attendance_logs
  const attendanceDb = db
    .prepare('SELECT day_label, rate FROM attendance_logs ORDER BY log_date DESC LIMIT 7')
    .all() as Array<{ day_label: string; rate: number }>;
  const attendanceSeries = attendanceDb
    .slice()
    .reverse()
    .map((row) => ({ d: String(row.day_label), v: Number(row.rate) }));

  // Department share series
  const deptCounts = new Map<Department, number>();
  for (const emp of empRows) {
    deptCounts.set(emp.dept, (deptCounts.get(emp.dept) ?? 0) + 1);
  }
  const departmentSeries = Array.from(deptCounts.entries()).map(([name, count]) => ({
    name,
    value: totalHeadcount > 0 ? Math.round((count / totalHeadcount) * 100) : 0,
    count,
    color: DEPT_COLORS[name],
  }));

  // Payroll monthly trend series
  const trendDb = db
    .prepare(
      `SELECT period, SUM(net_cents) AS total_net
       FROM payroll_entries
       GROUP BY period
       ORDER BY period ASC
       LIMIT 12`,
    )
    .all() as Array<{ period: string; total_net: number }>;
  const payrollTrendSeries = trendDb.map((r) => ({
    m: formatPeriodLabel(String(r.period)).split(' ')[0],
    v: Math.round(Number(r.total_net) / 100),
  }));

  // Celebrations: upcoming hire anniversaries derived from real employee hire_date
  const celebrations = empRows
    .map((emp) => {
      const parsed = new Date(emp.hireDate);
      const valid = !Number.isNaN(parsed.getTime());
      const dateStr = valid
        ? parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
        : emp.hireDate;
      return {
        id: emp.id,
        name: emp.name,
        date: dateStr,
        initials: emp.initials,
        color: emp.color,
      };
    })
    .slice(0, 5);

  const approvedDays = (type: DbLeaveRequest['type']) =>
    leaveRows
      .filter((l) => l.type === type && l.status === 'Approved')
      .reduce((sum, l) => sum + (Number.isFinite(l.daysCount) ? l.daysCount : 1), 0);

  return {
    employees: empRows,
    approvals: approvalRows,
    leaves: leaveRows,
    payrollRows,
    travelRequests: travelRows,
    notifications: notificationRows,
    auditLogs: auditRows,
    preferences: getPreferencesForUser(actorEmail),
    metrics: {
      totalHeadcount,
      activeHeadcount,
      presentRate: `${presentPct}%`,
      pendingCount,
      payrollPeriod: period,
      payrollPeriodLabel: formatPeriodLabel(period),
      availablePayrollPeriods,
      payrollTotalCents: effectivePayrollCents,
      payrollFormatted: formatCompactCurrency(effectivePayrollCents),
      attendanceSeries,
      departmentSeries,
      payrollTrendSeries,
      celebrations,
      leaveBalances: {
        annual: Math.max(0, 18 - approvedDays('Annual')),
        sick: Math.max(0, 7 - approvedDays('Sick')),
        casual: Math.max(0, 5 - approvedDays('Casual')),
      },
    },
  };
}

function sendError(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

export function registerHrRoutes(app: Express): void {
  app.use('/api/hr', requireAuth);

  app.get('/api/hr/bootstrap', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    res.json(buildBootstrapPayload(actor.email, period));
  });

  // Create employee
  app.post('/api/hr/employees', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const role = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const dept = normalizeDept(req.body?.dept);
    const location =
      typeof req.body?.location === 'string' && req.body.location.trim()
        ? req.body.location.trim()
        : 'Remote';
    const salaryGross = Math.max(
      0,
      Math.round(Number(req.body?.salaryGross ?? 7500) || 7500),
    );
    const hireDate =
      typeof req.body?.hireDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.hireDate)
        ? req.body.hireDate
        : new Date().toISOString().slice(0, 10);

    if (!name || !role) {
      sendError(res, 400, 'Employee name and role are required.');
      return;
    }

    const emailSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    const email = emailRaw || `${emailSlug || 'member'}@bolekhris.io`;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendError(res, 400, 'Provide a valid employee email address.');
      return;
    }

    const duplicate = db
      .prepare('SELECT id FROM employees WHERE LOWER(email) = ?')
      .get(email) as { id?: string } | undefined;
    if (duplicate?.id) {
      sendError(res, 409, 'An employee with that email address already exists.');
      return;
    }

    const id = `emp-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const initials = computeInitials(name);
    const color = DEPT_COLORS[dept] ?? '#6B7280';

    db.prepare(
      `INSERT INTO employees
       (id, name, email, role, dept, status, location, initials, color, hire_date, salary_gross, tax_rate, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, 0.20, ?, ?)`,
    ).run(id, name, email, role, dept, location, initials, color, hireDate, salaryGross, now, now);

    recordDailyAttendanceSnapshot();
    addNotification({
      title: 'New employee onboarded',
      detail: `${name} joined ${dept} (${location})`,
      tabIndex: 1,
    });
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'employee.create',
      entityType: 'employee',
      entityId: id,
      summary: `Added ${name} (${role}, ${dept})`,
    });

    if (shouldSendEmailAlerts(actor.email)) {
      const mail = buildNotificationEmail({
        recipientName: name,
        category: 'Directory',
        headline: 'Welcome to Bolek HRIS',
        summary: `${name} has been added to ${dept} (${location}).`,
        details: [
          { label: 'Role', value: role },
          { label: 'Department', value: dept },
          { label: 'Location', value: location },
          { label: 'Start Date', value: hireDate },
        ],
      });
      void dispatchEmail({ to: email, ...mail }).catch(() => {});
    }

    res.status(201).json(buildBootstrapPayload(actor.email));
  });

  // Bulk import employees from structured JSON rows
  app.post('/api/hr/employees/import', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rows = Array.isArray(req.body?.employees) ? req.body.employees : [];
    if (!rows.length || rows.length > 500) {
      sendError(res, 400, 'Provide between 1 and 500 employee records to import.');
      return;
    }

    const now = new Date().toISOString();
    let imported = 0;

    db.exec('BEGIN');
    try {
      const insertStmt = db.prepare(
        `INSERT OR IGNORE INTO employees
         (id, name, email, role, dept, status, location, initials, color, hire_date, salary_gross, tax_rate, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?, 0.20, ?, ?)`,
      );

      for (const raw of rows) {
        const rec = raw as Record<string, unknown>;
        const name = typeof rec.name === 'string' ? rec.name.trim() : '';
        const role = typeof rec.role === 'string' ? rec.role.trim() : '';
        const emailRaw = typeof rec.email === 'string' ? rec.email.trim().toLowerCase() : '';
        if (!name || !role || !emailRaw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
          continue;
        }
        const dept = normalizeDept(rec.dept);
        const location =
          typeof rec.location === 'string' && rec.location.trim() ? rec.location.trim() : 'Remote';
        const salaryGross = Math.max(0, Math.round(Number(rec.salaryGross ?? 7500) || 7500));
        const hireDate =
          typeof rec.hireDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.hireDate)
            ? rec.hireDate
            : now.slice(0, 10);

        const result = insertStmt.run(
          `emp-${crypto.randomUUID().slice(0, 10)}`,
          name,
          emailRaw,
          role,
          dept,
          location,
          computeInitials(name),
          DEPT_COLORS[dept] ?? '#6B7280',
          hireDate,
          salaryGross,
          now,
          now,
        );
        if (result.changes > 0) imported += 1;
      }

      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to import employee records.');
      return;
    }

    if (imported > 0) {
      recordDailyAttendanceSnapshot();
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'employee.import',
        entityType: 'employee',
        entityId: 'bulk',
        summary: `Imported ${imported} employee record${imported === 1 ? '' : 's'}`,
      });
    }

    res.json({ imported, ...buildBootstrapPayload(actor.email) });
  });

  // Update employee
  app.patch('/api/hr/employees/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      sendError(res, 404, 'Employee record not found.');
      return;
    }

    const current = mapEmployeeRow(row);
    const nextName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : current.name;
    const nextEmail =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim().toLowerCase()
        : current.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      sendError(res, 400, 'Provide a valid employee email address.');
      return;
    }
    if (nextEmail !== current.email.toLowerCase()) {
      const dup = db
        .prepare('SELECT id FROM employees WHERE LOWER(email) = ? AND id != ?')
        .get(nextEmail, id) as { id?: string } | undefined;
      if (dup?.id) {
        sendError(res, 409, 'Another employee with that email address already exists.');
        return;
      }
    }

    const nextStatus: EmployeeStatus =
      req.body?.status === 'On Leave'
        ? 'On Leave'
        : req.body?.status === 'Active'
          ? 'Active'
          : current.status;
    const nextRole =
      typeof req.body?.role === 'string' && req.body.role.trim()
        ? req.body.role.trim()
        : current.role;
    const nextLocation =
      typeof req.body?.location === 'string' && req.body.location.trim()
        ? req.body.location.trim()
        : current.location;
    const nextDept = req.body?.dept ? normalizeDept(req.body.dept) : current.dept;
    const nextSalary =
      req.body?.salaryGross !== undefined
        ? Math.max(0, Math.round(Number(req.body.salaryGross) || 0))
        : current.salaryGross;
    const nextHireDate =
      typeof req.body?.hireDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.hireDate)
        ? req.body.hireDate
        : current.hireDate;
    const nextInitials = computeInitials(nextName);
    const nextColor = DEPT_COLORS[nextDept] ?? current.color;

    db.prepare(
      `UPDATE employees
       SET name = ?, email = ?, status = ?, role = ?, location = ?, dept = ?, salary_gross = ?, hire_date = ?, initials = ?, color = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      nextName,
      nextEmail,
      nextStatus,
      nextRole,
      nextLocation,
      nextDept,
      nextSalary,
      nextHireDate,
      nextInitials,
      nextColor,
      new Date().toISOString(),
      id,
    );

    recordDailyAttendanceSnapshot();
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'employee.update',
      entityType: 'employee',
      entityId: id,
      summary: `Updated ${nextName} (${nextRole}, ${nextStatus})`,
    });

    res.json(buildBootstrapPayload(actor.email));
  });

  // Delete employee
  app.delete('/api/hr/employees/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      sendError(res, 404, 'Employee record not found.');
      return;
    }

    const current = mapEmployeeRow(row);
    db.prepare('DELETE FROM employees WHERE id = ?').run(id);
    recordDailyAttendanceSnapshot();

    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'employee.delete',
      entityType: 'employee',
      entityId: id,
      summary: `Removed ${current.name} from directory`,
    });

    res.json(buildBootstrapPayload(actor.email));
  });

  // Bulk update employee status
  app.post('/api/hr/employees/bulk-status', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids: string[] = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );
    const status: EmployeeStatus | null =
      req.body?.status === 'Active' || req.body?.status === 'On Leave' ? req.body.status : null;

    if (!ids.length || ids.length > 500 || !status) {
      sendError(res, 400, 'Select between 1 and 500 employees and a valid status.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    const now = new Date().toISOString();
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(
          `UPDATE employees SET status = ?, updated_at = ? WHERE id IN (${placeholders})`,
        )
        .run(status, now, ...ids);
      updatedCount = Number(result.changes || 0);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to update selected employees.');
      return;
    }

    if (updatedCount > 0) {
      recordDailyAttendanceSnapshot();
      addNotification({
        title: `Bulk status updated`,
        detail: `${updatedCount} employee${updatedCount === 1 ? '' : 's'} marked ${status}`,
        tabIndex: 1,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'employee.bulk_update',
        entityType: 'employee',
        entityId: 'bulk',
        summary: `Marked ${updatedCount} employee${updatedCount === 1 ? '' : 's'} as ${status}`,
      });
    }

    res.json({ updatedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Bulk delete employees
  app.post('/api/hr/employees/bulk-delete', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids: string[] = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );

    if (!ids.length || ids.length > 500) {
      sendError(res, 400, 'Select between 1 and 500 employees to delete.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    let deletedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(`DELETE FROM employees WHERE id IN (${placeholders})`)
        .run(...ids);
      deletedCount = Number(result.changes || 0);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to remove selected employees.');
      return;
    }

    if (deletedCount > 0) {
      recordDailyAttendanceSnapshot();
      addNotification({
        title: `Employees removed`,
        detail: `Removed ${deletedCount} employee${deletedCount === 1 ? '' : 's'} from directory`,
        tabIndex: 1,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'employee.bulk_delete',
        entityType: 'employee',
        entityId: 'bulk',
        summary: `Removed ${deletedCount} employee${deletedCount === 1 ? '' : 's'} from directory`,
      });
    }

    res.json({ deletedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Submit leave request
  app.post('/api/hr/leaves', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const type =
      req.body?.type === 'Sick' || req.body?.type === 'Casual' ? req.body.type : 'Annual';
    const dates = typeof req.body?.dates === 'string' ? req.body.dates.trim() : '';
    const daysRaw = typeof req.body?.days === 'string' ? req.body.days.trim() : '1 day';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!name || !dates) {
      sendError(res, 400, 'Provide both employee name and leave dates.');
      return;
    }

    const matchedEmp = db
      .prepare('SELECT id, email FROM employees WHERE LOWER(name) = LOWER(?)')
      .get(name) as { id?: string; email?: string } | undefined;

    const id = `leave-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const daysCount = Math.max(1, Number.parseInt(daysRaw, 10) || 1);
    const daysLabel = `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`;
    const initials = computeInitials(name);

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO leave_requests
         (id, employee_id, employee_name, type, dates, days, days_count, status, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      ).run(id, matchedEmp?.id ?? null, name, type, dates, daysLabel, daysCount, reason || null, now);

      db.prepare(
        `INSERT INTO approvals
         (id, ref_type, ref_id, name, type, dates, status, initials, category, created_at)
         VALUES (?, 'leave', ?, ?, ?, ?, 'Pending', ?, 'leave', ?)`,
      ).run(id, id, name, `${type} leave`, `${dates} · ${daysLabel}`, initials, now);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to record leave request.');
      return;
    }

    addNotification({
      title: `${type} leave requested`,
      detail: `${name} · ${dates} (${daysLabel})`,
      tabIndex: 2,
    });
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'leave.create',
      entityType: 'leave',
      entityId: id,
      summary: `Submitted ${type} leave for ${name} (${dates})`,
    });

    if (shouldSendEmailAlerts(actor.email)) {
      const targetEmail = matchedEmp?.email || actor.email;
      const mail = buildNotificationEmail({
        recipientName: name,
        category: 'Leave Submitted',
        headline: `${type} leave request received`,
        summary: `Dates: ${dates} (${daysLabel}). Pending People Ops review.`,
        details: [
          { label: 'Leave type', value: type },
          { label: 'Dates', value: dates },
          { label: 'Duration', value: daysLabel },
        ],
      });
      void dispatchEmail({ to: targetEmail, ...mail }).catch(() => {});
    }

    res.status(201).json(buildBootstrapPayload(actor.email));
  });

  // Submit travel request
  app.post('/api/hr/travel', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const who = typeof req.body?.who === 'string' ? req.body.who.trim() : '';
    const dates = typeof req.body?.dates === 'string' ? req.body.dates.trim() : '';
    const route = typeof req.body?.route === 'string' ? req.body.route.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const costDollars = Math.max(0, Number(req.body?.costDollars ?? 0));

    if (!title || !who || !dates) {
      sendError(res, 400, 'Provide trip title, traveler name, and dates.');
      return;
    }

    const matchedEmp = db
      .prepare('SELECT id, email FROM employees WHERE LOWER(name) = LOWER(?)')
      .get(who) as { id?: string; email?: string } | undefined;

    const id = `travel-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const costCents = Math.round(costDollars * 100);
    const costFormatted = formatCurrency(costCents);
    const initials = computeInitials(who);

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO travel_requests
         (id, employee_id, title, who, dates, cost, cost_cents, route, notes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`,
      ).run(
        id,
        matchedEmp?.id ?? null,
        title,
        who,
        dates,
        costFormatted,
        costCents,
        route || null,
        notes || null,
        now,
      );

      db.prepare(
        `INSERT INTO approvals
         (id, ref_type, ref_id, name, type, dates, status, initials, category, created_at)
         VALUES (?, 'travel', ?, ?, 'Travel request', ?, 'Pending', ?, 'travel', ?)`,
      ).run(id, id, who, `${dates}${route ? ` · ${route}` : ''}`, initials, now);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to record travel request.');
      return;
    }

    addNotification({
      title: 'Travel request submitted',
      detail: `${who} · ${title} (${costFormatted})`,
      tabIndex: 4,
    });
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'travel.create',
      entityType: 'travel',
      entityId: id,
      summary: `Submitted travel "${title}" for ${who} (${costFormatted})`,
    });

    if (shouldSendEmailAlerts(actor.email)) {
      const targetEmail = matchedEmp?.email || actor.email;
      const mail = buildNotificationEmail({
        recipientName: who,
        category: 'Travel Request',
        headline: `${title} submitted`,
        summary: `Travel authorization request for ${dates} (${costFormatted}) is pending review.`,
        details: [
          { label: 'Traveler', value: who },
          { label: 'Route', value: route || 'TBD' },
          { label: 'Estimated Cost', value: costFormatted },
        ],
      });
      void dispatchEmail({ to: targetEmail, ...mail }).catch(() => {});
    }

    res.status(201).json(buildBootstrapPayload(actor.email));
  });

  // Delete leave request (removes linked approval too)
  app.delete('/api/hr/leaves/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendError(res, 404, 'Leave request not found.');
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM leave_requests WHERE id = ?').run(id);
      db.prepare('DELETE FROM approvals WHERE id = ? OR (ref_type = ? AND ref_id = ?)').run(
        id,
        'leave',
        id,
      );
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to delete leave request.');
      return;
    }

    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'leave.delete',
      entityType: 'leave',
      entityId: id,
      summary: `Deleted leave request for ${String(existing.employee_name)}`,
    });

    res.json(buildBootstrapPayload(actor.email));
  });

  // Bulk update leave requests status
  app.post('/api/hr/leaves/bulk-status', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );
    const status =
      req.body?.status === 'Approved' ||
      req.body?.status === 'Rejected' ||
      req.body?.status === 'Pending'
        ? (req.body.status as 'Approved' | 'Rejected' | 'Pending')
        : null;

    if (!ids.length || ids.length > 500 || !status) {
      sendError(res, 400, 'Select between 1 and 500 leave requests and a valid status.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    const reviewedAt = status === 'Pending' ? null : new Date().toISOString();
    const reviewedBy = status === 'Pending' ? null : actor.email;
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(
          `UPDATE leave_requests SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id IN (${placeholders})`,
        )
        .run(status, reviewedBy, reviewedAt, ...ids);
      updatedCount = Number(result.changes || 0);
      db.prepare(`UPDATE approvals SET status = ?, reviewed_at = ? WHERE id IN (${placeholders})`).run(
        status,
        reviewedAt,
        ...ids,
      );
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to update selected leave requests.');
      return;
    }

    if (updatedCount > 0) {
      addNotification({
        title: 'Leave requests updated',
        detail: `${updatedCount} leave request${updatedCount === 1 ? '' : 's'} marked ${status}`,
        tabIndex: 2,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'leave.bulk_update',
        entityType: 'leave',
        entityId: 'bulk',
        summary: `Marked ${updatedCount} leave request${updatedCount === 1 ? '' : 's'} as ${status}`,
      });
    }

    res.json({ updatedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Bulk delete leave requests
  app.post('/api/hr/leaves/bulk-delete', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );

    if (!ids.length || ids.length > 500) {
      sendError(res, 400, 'Select between 1 and 500 leave requests to delete.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    let deletedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(`DELETE FROM leave_requests WHERE id IN (${placeholders})`)
        .run(...ids);
      deletedCount = Number(result.changes || 0);
      db.prepare(`DELETE FROM approvals WHERE id IN (${placeholders})`).run(...ids);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to remove selected leave requests.');
      return;
    }

    if (deletedCount > 0) {
      addNotification({
        title: 'Leave requests removed',
        detail: `Deleted ${deletedCount} leave request${deletedCount === 1 ? '' : 's'}`,
        tabIndex: 2,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'leave.bulk_delete',
        entityType: 'leave',
        entityId: 'bulk',
        summary: `Deleted ${deletedCount} leave request${deletedCount === 1 ? '' : 's'}`,
      });
    }

    res.json({ deletedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Update travel request
  app.patch('/api/hr/travel/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM travel_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendError(res, 404, 'Travel request not found.');
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : String(existing.title);
    const who =
      typeof req.body?.who === 'string' && req.body.who.trim()
        ? req.body.who.trim()
        : String(existing.who);
    const dates =
      typeof req.body?.dates === 'string' && req.body.dates.trim()
        ? req.body.dates.trim()
        : String(existing.dates);
    const route =
      typeof req.body?.route === 'string'
        ? req.body.route.trim()
        : existing.route
          ? String(existing.route)
          : '';
    const notes =
      typeof req.body?.notes === 'string'
        ? req.body.notes.trim()
        : existing.notes
          ? String(existing.notes)
          : '';
    const costCents =
      req.body?.costDollars !== undefined
        ? Math.max(0, Math.round(Number(req.body.costDollars || 0) * 100))
        : Number(existing.cost_cents || 0);
    const costFormatted = formatCurrency(costCents);

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE travel_requests
         SET title = ?, who = ?, dates = ?, cost = ?, cost_cents = ?, route = ?, notes = ?
         WHERE id = ?`,
      ).run(title, who, dates, costFormatted, costCents, route || null, notes || null, id);

      db.prepare(
        `UPDATE approvals SET name = ?, dates = ?, initials = ? WHERE id = ?`,
      ).run(who, `${dates}${route ? ` · ${route}` : ''}`, computeInitials(who), id);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to update travel request.');
      return;
    }

    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'travel.update',
      entityType: 'travel',
      entityId: id,
      summary: `Updated travel "${title}" for ${who}`,
    });

    res.json(buildBootstrapPayload(actor.email));
  });

  // Delete travel request (removes linked approval too)
  app.delete('/api/hr/travel/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM travel_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendError(res, 404, 'Travel request not found.');
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM travel_requests WHERE id = ?').run(id);
      db.prepare('DELETE FROM approvals WHERE id = ? OR (ref_type = ? AND ref_id = ?)').run(
        id,
        'travel',
        id,
      );
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to delete travel request.');
      return;
    }

    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'travel.delete',
      entityType: 'travel',
      entityId: id,
      summary: `Deleted travel "${String(existing.title)}" for ${String(existing.who)}`,
    });

    res.json(buildBootstrapPayload(actor.email));
  });

  // Bulk update travel requests status
  app.post('/api/hr/travel/bulk-status', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );
    const status =
      req.body?.status === 'Approved' ||
      req.body?.status === 'Rejected' ||
      req.body?.status === 'Pending'
        ? (req.body.status as 'Approved' | 'Rejected' | 'Pending')
        : null;

    if (!ids.length || ids.length > 500 || !status) {
      sendError(res, 400, 'Select between 1 and 500 travel requests and a valid status.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    const reviewedAt = status === 'Pending' ? null : new Date().toISOString();
    const reviewedBy = status === 'Pending' ? null : actor.email;
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(
          `UPDATE travel_requests SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id IN (${placeholders})`,
        )
        .run(status, reviewedBy, reviewedAt, ...ids);
      updatedCount = Number(result.changes || 0);
      db.prepare(`UPDATE approvals SET status = ?, reviewed_at = ? WHERE id IN (${placeholders})`).run(
        status,
        reviewedAt,
        ...ids,
      );
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to update selected travel requests.');
      return;
    }

    if (updatedCount > 0) {
      addNotification({
        title: 'Travel requests updated',
        detail: `${updatedCount} travel request${updatedCount === 1 ? '' : 's'} marked ${status}`,
        tabIndex: 4,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'travel.bulk_update',
        entityType: 'travel',
        entityId: 'bulk',
        summary: `Marked ${updatedCount} travel request${updatedCount === 1 ? '' : 's'} as ${status}`,
      });
    }

    res.json({ updatedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Bulk delete travel requests
  app.post('/api/hr/travel/bulk-delete', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );

    if (!ids.length || ids.length > 500) {
      sendError(res, 400, 'Select between 1 and 500 travel requests to delete.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    let deletedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(`DELETE FROM travel_requests WHERE id IN (${placeholders})`)
        .run(...ids);
      deletedCount = Number(result.changes || 0);
      db.prepare(`DELETE FROM approvals WHERE id IN (${placeholders})`).run(...ids);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to remove selected travel requests.');
      return;
    }

    if (deletedCount > 0) {
      addNotification({
        title: 'Travel requests removed',
        detail: `Deleted ${deletedCount} travel request${deletedCount === 1 ? '' : 's'}`,
        tabIndex: 4,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'travel.bulk_delete',
        entityType: 'travel',
        entityId: 'bulk',
        summary: `Deleted ${deletedCount} travel request${deletedCount === 1 ? '' : 's'}`,
      });
    }

    res.json({ deletedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Approve, reject, or reopen a request atomically across approvals, leaves, and travel
  app.post('/api/hr/approvals/:id/decision', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const decision: 'Pending' | 'Approved' | 'Rejected' =
      req.body?.decision === 'Rejected'
        ? 'Rejected'
        : req.body?.decision === 'Pending'
          ? 'Pending'
          : 'Approved';
    const reviewedAt = decision === 'Pending' ? null : new Date().toISOString();
    const reviewedBy = decision === 'Pending' ? null : actor.email;

    const approval = db.prepare('SELECT * FROM approvals WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;

    if (!approval) {
      sendError(res, 404, 'Approval item not found.');
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE approvals SET status = ?, reviewed_at = ? WHERE id = ?').run(
        decision,
        reviewedAt,
        id,
      );
      db.prepare(
        'UPDATE leave_requests SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?',
      ).run(decision, reviewedBy, reviewedAt, id);
      db.prepare(
        'UPDATE travel_requests SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?',
      ).run(decision, reviewedBy, reviewedAt, id);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to record approval decision.');
      return;
    }

    const targetName = String(approval.name);
    const reqType = String(approval.type);
    const reqDates = String(approval.dates);

    addNotification({
      title: `${reqType} ${decision.toLowerCase()}`,
      detail: `${targetName} · ${reqDates}`,
      tabIndex: String(approval.category) === 'travel' ? 4 : 2,
    });
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: `approval.${decision.toLowerCase()}`,
      entityType: String(approval.category),
      entityId: id,
      summary: `Marked ${reqType} for ${targetName} as ${decision}`,
    });

    if (decision !== 'Pending' && shouldSendEmailAlerts(actor.email)) {
      const matchedEmp = db
        .prepare('SELECT email FROM employees WHERE LOWER(name) = LOWER(?)')
        .get(targetName) as { email?: string } | undefined;
      const recipientEmail = matchedEmp?.email || actor.email;
      const mail = buildNotificationEmail({
        recipientName: targetName,
        category: 'Request Decision',
        headline: `${reqType} ${decision}`,
        summary: `Your ${reqType} (${reqDates}) has been ${decision.toLowerCase()}.`,
        details: [
          { label: 'Employee', value: targetName },
          { label: 'Request', value: reqType },
          { label: 'Dates', value: reqDates },
          { label: 'Status', value: decision },
        ],
      });
      void dispatchEmail({ to: recipientEmail, ...mail }).catch(() => {});
    }

    res.json(buildBootstrapPayload(actor.email));
  });

  // Bulk approve / reject / mark pending on approvals list
  app.post('/api/hr/approvals/bulk-decision', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );
    const decision: 'Pending' | 'Approved' | 'Rejected' | null =
      req.body?.decision === 'Approved' ||
      req.body?.decision === 'Rejected' ||
      req.body?.decision === 'Pending'
        ? req.body.decision
        : null;

    if (!ids.length || ids.length > 500 || !decision) {
      sendError(res, 400, 'Select between 1 and 500 approvals and a valid decision.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    const reviewedAt = decision === 'Pending' ? null : new Date().toISOString();
    const reviewedBy = decision === 'Pending' ? null : actor.email;
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(`UPDATE approvals SET status = ?, reviewed_at = ? WHERE id IN (${placeholders})`)
        .run(decision, reviewedAt, ...ids);
      updatedCount = Number(result.changes || 0);
      db.prepare(
        `UPDATE leave_requests SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id IN (${placeholders})`,
      ).run(decision, reviewedBy, reviewedAt, ...ids);
      db.prepare(
        `UPDATE travel_requests SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id IN (${placeholders})`,
      ).run(decision, reviewedBy, reviewedAt, ...ids);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to update selected approvals.');
      return;
    }

    if (updatedCount > 0) {
      addNotification({
        title: `Bulk approvals ${decision.toLowerCase()}`,
        detail: `${updatedCount} request${updatedCount === 1 ? '' : 's'} marked ${decision}`,
        tabIndex: 0,
      });
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: `approval.bulk_${decision.toLowerCase()}`,
        entityType: 'approval',
        entityId: 'bulk',
        summary: `Marked ${updatedCount} approval${updatedCount === 1 ? '' : 's'} as ${decision}`,
      });
    }

    res.json({ updatedCount, ...buildBootstrapPayload(actor.email) });
  });

  // Execute payroll run calculated from real employee salaries
  app.post('/api/hr/payroll/run', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const period =
      typeof req.body?.period === 'string' && /^\d{4}-\d{2}$/.test(req.body.period)
        ? req.body.period
        : currentIsoPeriod();

    const empRows = (
      db.prepare('SELECT * FROM employees ORDER BY name ASC').all() as Array<
        Record<string, unknown>
      >
    ).map(mapEmployeeRow);

    if (empRows.length === 0) {
      sendError(res, 400, 'Add employees to the directory before running payroll.');
      return;
    }

    const now = new Date().toISOString();
    let totalNetCents = 0;

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM payroll_entries WHERE period = ?').run(period);
      const insertStmt = db.prepare(
        `INSERT INTO payroll_entries
         (id, employee_id, period, name, dept, gross_cents, tax_cents, net_cents, gross, tax, net, status, paid_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', ?, ?)`,
      );

      for (const emp of empRows) {
        const grossCents = Math.round(emp.salaryGross * 100);
        const taxCents = Math.round(grossCents * emp.taxRate);
        const netCents = Math.max(0, grossCents - taxCents);
        totalNetCents += netCents;

        insertStmt.run(
          `pay-${period}-${emp.id}`,
          emp.id,
          period,
          emp.name,
          emp.dept,
          grossCents,
          taxCents,
          netCents,
          formatCurrency(grossCents),
          formatCurrency(taxCents),
          formatCurrency(netCents),
          now,
          now,
        );
      }

      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to finalize payroll run.');
      return;
    }

    const totalFormatted = formatCompactCurrency(totalNetCents);
    addNotification({
      title: `${formatPeriodLabel(period)} payroll completed`,
      detail: `${empRows.length} payslips finalized (${totalFormatted} net)`,
      tabIndex: 3,
    });
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'payroll.run',
      entityType: 'payroll',
      entityId: period,
      summary: `Executed ${formatPeriodLabel(period)} payroll for ${empRows.length} employees (${totalFormatted})`,
    });

    if (shouldSendEmailAlerts(actor.email)) {
      const mail = buildNotificationEmail({
        recipientName: actor.name,
        category: 'Payroll Run',
        headline: `${formatPeriodLabel(period)} payroll batch processed`,
        summary: `All ${empRows.length} payslips totaling ${totalFormatted} net have been marked Paid.`,
        details: [
          { label: 'Pay Period', value: formatPeriodLabel(period) },
          { label: 'Total Payslips', value: String(empRows.length) },
          { label: 'Net Disbursement', value: totalFormatted },
          { label: 'Status', value: 'Paid' },
        ],
      });
      void dispatchEmail({ to: actor.email, ...mail }).catch(() => {});
    }

    res.json(buildBootstrapPayload(actor.email, period));
  });

  // Update single payroll entry status
  app.patch('/api/hr/payroll/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM payroll_entries WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendError(res, 404, 'Payslip entry not found.');
      return;
    }

    const status = req.body?.status === 'Processing' ? 'Processing' : 'Paid';
    const paidAt = status === 'Paid' ? new Date().toISOString() : null;
    const period = String(existing.period);

    db.prepare('UPDATE payroll_entries SET status = ?, paid_at = ? WHERE id = ?').run(
      status,
      paidAt,
      id,
    );

    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'payroll.update',
      entityType: 'payroll',
      entityId: id,
      summary: `Marked ${String(existing.name)} (${period}) payslip as ${status}`,
    });

    res.json(buildBootstrapPayload(actor.email, period));
  });

  // Delete single payroll entry
  app.delete('/api/hr/payroll/:id', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM payroll_entries WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendError(res, 404, 'Payslip entry not found.');
      return;
    }

    const period = String(existing.period);
    db.prepare('DELETE FROM payroll_entries WHERE id = ?').run(id);

    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'payroll.delete',
      entityType: 'payroll',
      entityId: id,
      summary: `Deleted ${String(existing.name)} (${period}) payslip`,
    });

    res.json(buildBootstrapPayload(actor.email, period));
  });

  // Bulk update payroll entries status
  app.post('/api/hr/payroll/bulk-status', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );
    const status =
      req.body?.status === 'Paid' || req.body?.status === 'Processing'
        ? (req.body.status as 'Paid' | 'Processing')
        : null;
    const period = typeof req.body?.period === 'string' ? req.body.period : undefined;

    if (!ids.length || ids.length > 500 || !status) {
      sendError(res, 400, 'Select between 1 and 500 payslips and a valid status.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    const paidAt = status === 'Paid' ? new Date().toISOString() : null;
    let updatedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(`UPDATE payroll_entries SET status = ?, paid_at = ? WHERE id IN (${placeholders})`)
        .run(status, paidAt, ...ids);
      updatedCount = Number(result.changes || 0);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to update selected payslips.');
      return;
    }

    if (updatedCount > 0) {
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'payroll.bulk_update',
        entityType: 'payroll',
        entityId: period || 'bulk',
        summary: `Marked ${updatedCount} payslip${updatedCount === 1 ? '' : 's'} as ${status}`,
      });
    }

    res.json({ updatedCount, ...buildBootstrapPayload(actor.email, period) });
  });

  // Bulk delete payroll entries
  app.post('/api/hr/payroll/bulk-delete', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim()),
      ),
    );
    const period = typeof req.body?.period === 'string' ? req.body.period : undefined;

    if (!ids.length || ids.length > 500) {
      sendError(res, 400, 'Select between 1 and 500 payslips to delete.');
      return;
    }

    const placeholders = ids.map(() => '?').join(', ');
    let deletedCount = 0;

    db.exec('BEGIN');
    try {
      const result = db
        .prepare(`DELETE FROM payroll_entries WHERE id IN (${placeholders})`)
        .run(...ids);
      deletedCount = Number(result.changes || 0);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendError(res, 500, 'Unable to delete selected payslips.');
      return;
    }

    if (deletedCount > 0) {
      addAuditLog({
        actorEmail: actor.email,
        actorName: actor.name,
        action: 'payroll.bulk_delete',
        entityType: 'payroll',
        entityId: period || 'bulk',
        summary: `Deleted ${deletedCount} payslip${deletedCount === 1 ? '' : 's'}`,
      });
    }

    res.json({ deletedCount, ...buildBootstrapPayload(actor.email, period) });
  });

  // Record attendance snapshot
  app.post('/api/hr/attendance/record', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    recordDailyAttendanceSnapshot();
    addAuditLog({
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'attendance.snapshot',
      entityType: 'attendance',
      entityId: new Date().toISOString().slice(0, 10),
      summary: 'Recorded daily attendance snapshot',
    });
    res.json(buildBootstrapPayload(actor.email));
  });

  // Notifications read & clear state
  app.post('/api/hr/notifications/read-all', (req: AuthenticatedRequest, res) => {
    db.prepare('UPDATE notifications SET unread = 0').run();
    res.json(buildBootstrapPayload(req.sessionUser!.email));
  });

  app.post('/api/hr/notifications/clear-read', (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM notifications WHERE unread = 0').run();
    res.json(buildBootstrapPayload(req.sessionUser!.email));
  });

  app.post('/api/hr/notifications/:id/read', (req: AuthenticatedRequest, res) => {
    db.prepare('UPDATE notifications SET unread = 0 WHERE id = ?').run(req.params.id);
    res.json(buildBootstrapPayload(req.sessionUser!.email));
  });

  // Update authenticated workspace profile
  app.patch('/api/hr/profile', (req: AuthenticatedRequest, res) => {
    const actor = req.sessionUser!;
    const nextName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const nextRole = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    const nextLocation = typeof req.body?.location === 'string' ? req.body.location.trim() : '';

    if (nextName.length < 2) {
      sendError(res, 400, 'Display name must be at least 2 characters.');
      return;
    }

    const updatedUser = buildAndIssueSession(res, {
      email: actor.email,
      name: nextName,
      role: nextRole || actor.role,
      location: nextLocation || actor.location,
      provider: actor.provider,
      avatarUrl: actor.avatarUrl,
      idPrefix: actor.id.split('-')[0] || 'usr',
    });

    addAuditLog({
      actorEmail: updatedUser.email,
      actorName: updatedUser.name,
      action: 'profile.update',
      entityType: 'profile',
      entityId: updatedUser.id,
      summary: `Updated profile (${updatedUser.name}, ${updatedUser.role})`,
    });

    res.json({
      user: updatedUser,
      ...buildBootstrapPayload(updatedUser.email),
    });
  });

  // Persist workspace preferences per authenticated user
  app.put('/api/hr/preferences', (req: AuthenticatedRequest, res) => {
    const email = req.sessionUser!.email.toLowerCase();
    const existing = getPreferencesForUser(email);

    const tone = req.body?.tone === 'dark' ? 'dark' : req.body?.tone === 'light' ? 'light' : existing.tone;
    const compact = typeof req.body?.compact === 'boolean' ? req.body.compact : existing.compact;
    const sound = typeof req.body?.sound === 'boolean' ? req.body.sound : existing.sound;
    const emailAlerts =
      typeof req.body?.emailAlerts === 'boolean' ? req.body.emailAlerts : existing.emailAlerts;

    db.prepare(
      `INSERT OR REPLACE INTO user_preferences (email, tone, compact, sound, email_alerts, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      email,
      tone,
      compact ? 1 : 0,
      sound ? 1 : 0,
      emailAlerts ? 1 : 0,
      new Date().toISOString(),
    );

    res.json({
      preferences: { tone, compact, sound, emailAlerts },
    });
  });
}
