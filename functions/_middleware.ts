import worker from '../cloudflare/worker';

interface PagesContext {
  request: Request;
  env: { ORIGIN_URL?: string };
  next(): Promise<Response>;
}

export function onRequest(context: PagesContext): Promise<Response> {
  return worker.fetch(context.request, {
    ORIGIN_URL: context.env.ORIGIN_URL,
    ASSETS: { fetch: () => context.next() },
  });
}
