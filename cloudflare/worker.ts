/**
 * Cloudflare Worker Gateway for Bolek HRIS
 *
 * Bridges Cloudflare Pages / Zero Trust Access / Custom Domains to the Node 22 Express
 * origin while preserving Cf-Access-Jwt-Assertion, CF_Authorization cookies, WebAuthn origin
 * headers, and HttpOnly session cookies.
 */

export interface WorkerEnv {
  ORIGIN_URL: string;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const incomingUrl = new URL(request.url);

    if (incomingUrl.protocol === 'http:' && incomingUrl.hostname !== 'localhost') {
      incomingUrl.protocol = 'https:';
      return Response.redirect(incomingUrl.toString(), 301);
    }

    const originBase = (env.ORIGIN_URL || '').replace(/\/$/, '');
    if (!originBase) {
      return new Response(
        JSON.stringify({ error: 'ORIGIN_URL binding is not configured on this Worker.' }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      );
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
    const responseHeaders = new Headers(upstreamRes.headers);
    responseHeaders.set('X-Content-Type-Options', 'nosniff');
    responseHeaders.set('X-Frame-Options', 'SAMEORIGIN');
    responseHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: responseHeaders,
    });
  },
};
