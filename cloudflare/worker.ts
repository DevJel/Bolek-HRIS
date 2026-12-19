/**
 * Shared Cloudflare request proxy for Bolek HRIS Pages middleware.
 *
 * Bridges Cloudflare Pages / Zero Trust Access to the Node 22 Express
 * origin while preserving Cf-Access-Jwt-Assertion, CF_Authorization cookies, WebAuthn origin
 * headers, and HttpOnly session cookies.
 */

export interface WorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  ORIGIN_URL?: string;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const incomingUrl = new URL(request.url);

    if (incomingUrl.protocol === 'http:' && incomingUrl.hostname !== 'localhost') {
      incomingUrl.protocol = 'https:';
      return Response.redirect(incomingUrl.toString(), 301);
    }

    const isOriginRequest =
      incomingUrl.pathname === '/api' ||
      incomingUrl.pathname.startsWith('/api/') ||
      incomingUrl.pathname === '/auth' ||
      incomingUrl.pathname.startsWith('/auth/');

    if (!isOriginRequest) {
      return withSecurityHeaders(await env.ASSETS.fetch(request));
    }

    const originBase = env.ORIGIN_URL?.replace(/\/+$/, '');
    if (!originBase) {
      return withSecurityHeaders(new Response(
        JSON.stringify({ error: 'ORIGIN_URL binding is not configured on this Worker.' }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      ));
    }

    const targetUrl = new URL(`${originBase}${incomingUrl.pathname}${incomingUrl.search}`);
    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.set('x-forwarded-host', incomingUrl.host);
    forwardedHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

    const upstreamReq = new Request(targetUrl.toString(), {
      method: request.method,
      headers: forwardedHeaders,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });

    const upstreamRes = await fetch(upstreamReq);
    return withSecurityHeaders(new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: upstreamRes.headers,
    }));
  },
};

function withSecurityHeaders(response: Response): Response {
  const responseHeaders = new Headers(response.headers);
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  responseHeaders.set('X-Frame-Options', 'SAMEORIGIN');
  responseHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}
