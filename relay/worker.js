// The relay between the feedback page and the private repository. It runs as a Cloudflare Worker.
// It checks that a person is sending, writes the message as an issue, and keeps nothing.
// Secrets, set in Cloudflare and never written here: GITHUB_TOKEN, TURNSTILE_SECRET.
const SITE = 'https://aester-orbitalsystem.github.io';
const INBOX = 'aester-orbitalsystem/nebula-inbox';
const MAX_BODY = 40000, MAX_PER_MINUTE = 10;

const KINDS = { problem: { label: 'bug', name: 'Bug' }, idea: { label: 'enhancement', name: 'Idea' } };
const OFTEN = { always: 'Every time', sometimes: 'Sometimes', once: 'Only once', unknown: 'Not tried again' };
const DETAILS = { version: 'Nebula', daw: 'DAW', system: 'System', graphics: 'Graphics', audio: 'Audio', used: 'Used on' };

const headers = { 'Access-Control-Allow-Origin': SITE, 'Vary': 'Origin' };
const answer = (status, data) => Response.json(data, { status, headers });

const clean = (value, max) => typeof value === 'string'
  ? value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '';
const oneLine = (value, max) => clean(value, max).replace(/\s+/g, ' ');

// A code block shows the text as it was typed: no mention, link or image comes alive in it. It must be longer than any row of ` inside.
function quote(text) {
  const wrapped = text.split('\n').map(line => line.replace(/(.{1,100})(\s+|$)/g, '$1\n').trimEnd()).join('\n');
  const longest = Math.max(0, ...(text.match(/`+/g) || []).map(run => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}text\n${wrapped}\n${fence}`;
}

// A brake for each of Cloudflare's machines, so that a flood never fills the inbox. It counts messages, not people.
let minute = 0, count = 0;
function tooMany() {
  const now = Math.floor(Date.now() / 60000);
  if (now !== minute) { minute = now; count = 0; }
  return ++count > MAX_PER_MINUTE;
}

// Something to repair in Cloudflare's settings, not in the message.
class Setup extends Error {}

async function isPerson(token, secret) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const reply = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, response: token })
  });
  const result = await reply.json();
  if (result['error-codes']?.some(code => code.endsWith('-input-secret'))) throw new Setup('secret');
  return result.success === true && result.hostname === new URL(SITE).hostname;
}

const github = (path, token, data) => fetch('https://api.github.com/repos/' + INBOX + path, {
  method: 'POST',
  headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'nebula-feedback' },
  body: JSON.stringify(data)
});

async function receive(request, env) {
  if (request.headers.get('Origin') !== SITE) return answer(403, { error: 'origin' });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return answer(413, { error: 'size' });
  let form;
  try { form = JSON.parse(raw); } catch { return answer(400, { error: 'format' }); }
  if (!form || typeof form !== 'object') return answer(400, { error: 'format' });
  if (form.website) return answer(200, { ok: true, email: false });   // a field people never see: only robots fill it in

  const kind = Object.hasOwn(KINDS, form.kind) ? KINDS[form.kind] : null;
  const message = clean(form.message, 5000);
  const email = oneLine(form.email, 200);
  if (!kind || !message || (email && !/^[^\s@]+@[^\s@]+$/.test(email))) return answer(400, { error: 'content' });
  if (!env.TURNSTILE_SECRET || !env.GITHUB_TOKEN) throw new Setup(env.TURNSTILE_SECRET ? 'no-token' : 'no-secret');
  if (!await isPerson(form.token, env.TURNSTILE_SECRET)) return answer(403, { error: 'check' });
  if (tooMany()) return answer(429, { error: 'busy' });

  const details = [];
  if (Object.hasOwn(OFTEN, form.often)) details.push('Happens again: ' + OFTEN[form.often]);
  for (const [field, name] of Object.entries(DETAILS)) {
    const value = oneLine(form[field], 200);
    if (value) details.push(name + ': ' + value);
  }
  const title = kind.name + ': ' + (message.length > 70 ? oneLine(message, 70) + '…' : oneLine(message, 70));
  const created = await github('/issues', env.GITHUB_TOKEN, {
    title, labels: [kind.label], body: quote(message) + (details.length ? '\n\n' + quote(details.join('\n')) : '')
  });
  if (!created.ok) {
    console.error('GitHub refused the message: ' + created.status);
    return answer(502, { error: 'inbox-' + created.status });
  }
  // The address goes in a comment of its own, which the inbox deletes later. See cleanup.yml there.
  let kept = false;
  if (email) {
    const { number } = await created.json();
    kept = (await github(`/issues/${number}/comments`, env.GITHUB_TOKEN, { body: '<!-- contact -->\n' + quote(email) })).ok;
  }
  return answer(200, { ok: true, email: kept });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'POST') return answer(405, { error: 'method' });
    try { return await receive(request, env); }
    catch (error) { console.error(error.name); return answer(502, { error: error instanceof Setup ? error.message : 'relay' }); }
  }
};
