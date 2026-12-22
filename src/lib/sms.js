// SMS through any provider with a simple web address. Nothing is sent until the owner adds the provider's secrets:
//   SMS_URL   e.g. https://provider.example/send?key={key}&to={to}&text={text}
//   SMS_KEY   the provider's key (used wherever {key} stands)
//   SMS_BODY  optional JSON template; when present the request is a POST
export const smsReady = (env) => !!env.SMS_URL;
export async function sendSms(env, to, text) {
  const v = { to, text, key: env.SMS_KEY ?? '' }, fill = (s, f) => s.replace(/\{(to|text|key)\}/g, (_, k) => f(v[k]));
  const url = fill(env.SMS_URL, encodeURIComponent);
  const init = env.SMS_BODY ? { method: 'POST', headers: { 'content-type': 'application/json', ...(env.SMS_KEY && { authorization: 'Bearer ' + env.SMS_KEY }) }, body: fill(env.SMS_BODY, (x) => JSON.stringify(x).slice(1, -1)) } : {};
  const r = await (env.fetch ?? fetch)(url, init);
  if (!r.ok) throw new Error('sms provider answered ' + r.status);
}
