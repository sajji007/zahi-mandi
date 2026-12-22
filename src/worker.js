// Cloudflare Worker: /api/* goes to the API, everything else is the website in /public.
import { handle, cleanup } from './api.js';
import { flushPush } from './lib/push.js';
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const push = (env) => flushPush(env).catch((e) => console.error('push', e?.message));
export default {
  async fetch(req, env, ctx) {
    const { pathname } = new URL(req.url);
    // proves to Android that the Play Store app and this site belong together
    if (pathname === '/.well-known/assetlinks.json') return Response.json((env.ANDROID_SHA256 ?? '').split(',').filter(Boolean).map((f) => ({ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'pk.zahi.mandi', sha256_cert_fingerprints: [f.trim()] } })));
    if (pathname === '/privacy' || pathname === '/terms' || pathname === '/delete-account') return Response.redirect(new URL('/#' + { '/privacy': 'privacy', '/terms': 'terms', '/delete-account': 'delete' }[pathname], req.url), 302);
    const isApi = pathname.startsWith('/api/'), res = isApi ? await handle(req, env) : await env.ASSETS.fetch(req);
    if (isApi && req.method === 'POST' && res.ok) ctx.waitUntil(push(env));
    const out = new Response(res.body, res);
    out.headers.set('content-security-policy', CSP);
    out.headers.set('x-content-type-options', 'nosniff');
    out.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    out.headers.set('strict-transport-security', 'max-age=31536000');
    return out;
  },
  scheduled: (e, env, ctx) => ctx.waitUntil(e.cron === '15 21 * * *' ? cleanup(env.DB, env.PHOTOS) : push(env)),
};
