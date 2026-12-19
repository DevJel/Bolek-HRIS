interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface WorkersAiBinding {
  run(
    model: string,
    input: { messages: ModelMessage[]; max_tokens: number },
  ): Promise<{ response?: unknown }>;
}

interface PagesEnv {
  AI?: WorkersAiBinding;
  ORIGIN_URL?: string;
}

interface PagesContext {
  request: Request;
  env: PagesEnv;
}

const MODEL = '@cf/meta/llama-3.1-8b-instruct';
const MAX_BODY_BYTES = 16_000;
const MAX_MESSAGES = 11;
const MAX_MESSAGE_LENGTH = 1_200;
const MAX_CONVERSATION_LENGTH = 8_000;
const SYSTEM_PROMPT = `You are the Bolek HRIS app-help assistant. Help users with general questions about the Dashboard, Employees, Leave, Payroll, Travel, and Profile areas. The only app-specific facts you know are the app name and those area names; do not invent controls, permissions, workflows, or routes. You have no access to the app, accounts, employee records, payroll, or organization policies, and must never claim otherwise. Do not request or repeat personal, employee, or payroll information. If a question needs details you do not know, private records, or company-specific policy, explain that you cannot access them and direct the user to an authorized HR administrator. Keep answers concise and focused on general app usage.`;

export async function onRequestPost({ request, env }: PagesContext): Promise<Response> {
  if (!env.AI) {
    return jsonResponse({ error: 'The app-help assistant is not configured.' }, 503);
  }

  const originValue = env.ORIGIN_URL?.trim();
  if (!originValue) {
    return jsonResponse({ error: 'The app-help assistant is not configured.' }, 503);
  }

  const originHeader = request.headers.get('origin');
  if (originHeader && originHeader !== new URL(request.url).origin) {
    return jsonResponse({ error: 'This request is not allowed.' }, 403);
  }

  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return jsonResponse({ error: 'A JSON request body is required.' }, 415);
  }

  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'The message is too large.' }, 413);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'The message is too large.' }, 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'Invalid chat request.' }, 400);
  }

  const messages = parseMessages(payload);
  if (!messages) {
    return jsonResponse({ error: 'Invalid chat request.' }, 400);
  }

  let origin: URL;
  try {
    origin = new URL(originValue);
  } catch {
    return jsonResponse({ error: 'The app-help assistant is not configured.' }, 503);
  }
  if (
    origin.protocol !== 'https:' &&
    origin.hostname !== 'localhost' &&
    origin.hostname !== '127.0.0.1'
  ) {
    return jsonResponse({ error: 'The app-help assistant is not configured.' }, 503);
  }

  const publicUrl = new URL(request.url);
  const sessionHeaders = new Headers({ accept: 'application/json' });
  const cookie = request.headers.get('cookie');
  const accessAssertion = request.headers.get('cf-access-jwt-assertion');
  if (cookie) sessionHeaders.set('cookie', cookie);
  if (accessAssertion) sessionHeaders.set('cf-access-jwt-assertion', accessAssertion);
  sessionHeaders.set('x-forwarded-host', publicUrl.host);
  sessionHeaders.set('x-forwarded-proto', publicUrl.protocol.slice(0, -1));

  let sessionResponse: Response;
  try {
    sessionResponse = await fetch(new URL('/api/auth/session', origin), {
      headers: sessionHeaders,
      redirect: 'manual',
    });
  } catch (error) {
    console.error('Unable to verify the app-help assistant session.', error);
    return jsonResponse({ error: 'Unable to verify your sign-in. Please try again.' }, 502);
  }

  if (!sessionResponse.ok) {
    if (sessionResponse.status === 401 || sessionResponse.status === 403) {
      return jsonResponse({ error: 'Please sign in to use the app-help assistant.' }, 401);
    }
    return jsonResponse({ error: 'Unable to verify your sign-in. Please try again.' }, 502);
  }

  let session: unknown;
  try {
    session = await sessionResponse.json();
  } catch {
    return jsonResponse({ error: 'Unable to verify your sign-in. Please try again.' }, 502);
  }
  if (!isRecord(session) || !session.user) {
    return jsonResponse({ error: 'Please sign in to use the app-help assistant.' }, 401);
  }

  try {
    const result = await env.AI.run(MODEL, {
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      max_tokens: 300,
    });
    if (typeof result.response !== 'string' || !result.response.trim()) {
      console.error('Workers AI returned an empty app-help assistant response.');
      return jsonResponse({ error: 'The assistant could not answer just now. Please try again.' }, 502);
    }
    return jsonResponse({ response: result.response.trim() });
  } catch (error) {
    console.error('Workers AI app-help assistant request failed.', error);
    return jsonResponse({ error: 'The assistant could not answer just now. Please try again.' }, 502);
  }
}

function parseMessages(payload: unknown): ChatMessage[] | null {
  if (!isRecord(payload) || !Array.isArray(payload.messages)) return null;
  if (payload.messages.length < 1 || payload.messages.length > MAX_MESSAGES) return null;

  const messages: ChatMessage[] = [];
  let totalLength = 0;
  for (const [index, item] of payload.messages.entries()) {
    if (
      !isRecord(item) ||
      typeof item.content !== 'string' ||
      item.content.trim().length === 0 ||
      item.content.length > MAX_MESSAGE_LENGTH
    ) {
      return null;
    }

    const expectedRole = index % 2 === 0 ? 'user' : 'assistant';
    if (item.role !== expectedRole) return null;
    totalLength += item.content.length;
    if (totalLength > MAX_CONVERSATION_LENGTH) return null;
    messages.push({ role: expectedRole, content: item.content.trim() });
  }

  return messages.at(-1)?.role === 'user' ? messages : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'strict-origin-when-cross-origin',
    },
  });
}
