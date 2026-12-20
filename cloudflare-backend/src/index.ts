import { DurableObject } from "cloudflare:workers";

interface Env {
  HRIS_DB: DurableObjectNamespace<WorkspaceDatabase>;
  ALLOWED_ORIGIN?: string;
}

/**
 * One named workspace database actor. All SQL access stays inside this Durable
 * Object; the public Worker never accepts arbitrary SQL from callers.
 *
 * This is the storage/runtime foundation only. Do not point Pages ORIGIN_URL
 * here until the HR, authentication, passkey, email, and session routes have
 * been ported and verified.
 */
export class WorkspaceDatabase extends DurableObject {
  private initialized = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.initialize();
  }

  private initialize() {
    if (this.initialized) return;
    const sql = this.ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS workspace_users (
      email TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
      location TEXT NOT NULL, provider TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, last_login_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL, dept TEXT NOT NULL, status TEXT NOT NULL, location TEXT NOT NULL,
      initials TEXT NOT NULL, color TEXT NOT NULL, hire_date TEXT NOT NULL,
      salary_gross INTEGER NOT NULL DEFAULT 7500, tax_rate REAL NOT NULL DEFAULT 0.20,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS leave_requests (
      id TEXT PRIMARY KEY, employee_id TEXT, employee_name TEXT NOT NULL, type TEXT NOT NULL,
      dates TEXT NOT NULL, days TEXT NOT NULL, days_count INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL, reason TEXT, reviewed_by TEXT, reviewed_at TEXT, created_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS travel_requests (
      id TEXT PRIMARY KEY, employee_id TEXT, title TEXT NOT NULL, who TEXT NOT NULL,
      dates TEXT NOT NULL, cost TEXT NOT NULL, cost_cents INTEGER NOT NULL DEFAULT 0,
      route TEXT, notes TEXT, status TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT,
      created_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY, ref_type TEXT NOT NULL, ref_id TEXT NOT NULL, name TEXT NOT NULL,
      type TEXT NOT NULL, dates TEXT NOT NULL, status TEXT NOT NULL, initials TEXT NOT NULL,
      category TEXT NOT NULL, created_at TEXT NOT NULL, reviewed_at TEXT
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS payroll_entries (
      id TEXT PRIMARY KEY, employee_id TEXT, period TEXT NOT NULL, name TEXT NOT NULL,
      dept TEXT NOT NULL, gross_cents INTEGER NOT NULL, tax_cents INTEGER NOT NULL,
      net_cents INTEGER NOT NULL, gross TEXT NOT NULL, tax TEXT NOT NULL, net TEXT NOT NULL,
      status TEXT NOT NULL, paid_at TEXT, created_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS attendance_logs (
      log_date TEXT PRIMARY KEY, day_label TEXT NOT NULL, present_count INTEGER NOT NULL,
      total_count INTEGER NOT NULL, rate REAL NOT NULL, updated_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, detail TEXT NOT NULL,
      tab_index INTEGER NOT NULL DEFAULT 0, unread INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS user_preferences (
      email TEXT PRIMARY KEY, tone TEXT NOT NULL DEFAULT 'light', compact INTEGER NOT NULL DEFAULT 0,
      sound INTEGER NOT NULL DEFAULT 1, email_alerts INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, email TEXT NOT NULL, user_name TEXT NOT NULL, label TEXT NOT NULL,
      public_key_b64url TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0,
      transports TEXT, created_at TEXT NOT NULL, last_used_at TEXT
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY, actor_email TEXT NOT NULL, actor_name TEXT NOT NULL, action TEXT NOT NULL,
      entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS auth_challenges (
      token TEXT PRIMARY KEY, kind TEXT NOT NULL, payload TEXT NOT NULL, expires_at INTEGER NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, company TEXT NOT NULL,
      team_size TEXT NOT NULL, message TEXT, created_at TEXT NOT NULL
    )`);
    sql.exec("CREATE INDEX IF NOT EXISTS idx_employees_dept_status ON employees(dept, status)");
    sql.exec("CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests(status)");
    sql.exec("CREATE INDEX IF NOT EXISTS idx_travel_requests_status ON travel_requests(status)");
    sql.exec("CREATE INDEX IF NOT EXISTS idx_payroll_period ON payroll_entries(period)");
    sql.exec("CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at)");
    sql.exec("CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry ON auth_challenges(expires_at)");
    this.initialized = true;
  }

  async fetch(request: Request): Promise<Response> {
    this.initialize();
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/_internal/health") {
      const row = this.ctx.storage.sql.exec<{ count: number }>(
        "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table'"
      ).one();
      return Response.json({ status: "ok", storage: "durable-object-sqlite", tables: row.count });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/api/health") {
      const id = env.HRIS_DB.idFromName("bolek-hris-production");
      const db = env.HRIS_DB.get(id);
      const response = await db.fetch("https://hris-db.internal/_internal/health");
      if (!response.ok) return Response.json({ status: "error" }, { status: 503 });
      const result = await response.json();
      return Response.json({ status: "ok", service: "bolek-hris-api", database: result });
    }
    return Response.json({ error: "Route not implemented" }, { status: 501 });
  },
};
