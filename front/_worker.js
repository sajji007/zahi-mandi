// Some Pakistani networks reset connections to Cloudflare Workers addresses but open Cloudflare Pages.
// This small Pages project owns mandi.zahi.pk and hands every request to the real Worker inside Cloudflare.
export default { fetch: (req, env) => env.TARGET.fetch(req) };
