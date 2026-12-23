// node --test tests/worker.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const url = 'data:text/javascript;base64,' + fs.readFileSync(new URL('../relay/worker.js', import.meta.url)).toString('base64');
const SITE = 'https://aester-orbitalsystem.github.io', env = { GITHUB_TOKEN: 'gh', TURNSTILE_SECRET: 'ts' };
let n = 0;
async function setup(o = {}) {
  const worker = (await import(url + '#' + n++)).default, calls = [];
  globalThis.fetch = async (to, init) => {
    const data = JSON.parse(init.body); calls.push({ to, data });
    if (to.includes('siteverify')) return Response.json({ success: data.response === 'good' && !o.secret, 'error-codes': o.secret ? ['invalid-input-secret'] : [], hostname: o.host || 'aester-orbitalsystem.github.io' });
    if (o.down) throw new TypeError('down');
    return to.endsWith('/comments') ? Response.json({}, { status: o.comment || 201 }) : Response.json({ number: 7 }, { status: o.issue || 201 });
  };
  const send = (data, origin = SITE) => worker.fetch(new Request('https://relay.test', { method: 'POST', headers: { Origin: origin }, body: typeof data === 'string' ? data : JSON.stringify({ kind: 'problem', message: 'It crashed', token: 'good', ...data }) }), env);
  return { worker, calls, send };
}
test('a bug becomes an issue, the address a comment', async () => {
  const { calls, send } = await setup();
  const r = await send({ often: 'always', daw: 'FL Studio', email: 'a@b.fr' });
  assert.deepEqual([r.status, await r.json()], [200, { ok: true, email: true }]);
  assert.equal(calls.length, 3); assert.equal(calls[1].data.labels[0], 'bug');
  assert.match(calls[1].data.body, /It crashed[\s\S]*Every time[\s\S]*DAW: FL Studio/);
  assert.ok(!JSON.stringify(calls[1].data).includes('a@b.fr')); assert.match(calls[2].data.body, /^<!-- contact -->[\s\S]*a@b\.fr/);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), SITE);
});
test('an idea has its own label', async () => { const { calls, send } = await setup(); await send({ kind: 'idea' }); assert.equal(calls[1].data.labels[0], 'enhancement'); });
test('nothing in the text comes alive', async () => {
  const { calls, send } = await setup(); await send({ message: '````\n@someone ![x](http://y)\n' + 'word '.repeat(80), daw: 'x\n```\n@y' });
  const [first, ...rest] = calls[1].data.body.split('\n'); assert.equal(first, '`````text'); assert.ok(rest.includes('`````'));
  assert.match(calls[1].data.body, /DAW: x ``` @y/); assert.ok(calls[1].data.body.split('\n').every(l => l.length <= 101));
});
test('refusals write nothing', async () => {
  for (const [data, status, origin] of [[{ token: 'bad' }, 403], [{ token: undefined }, 403], [{ message: ' ' }, 400], [{ kind: 'constructor' }, 400], [{ email: 'nope' }, 400], [{}, 403, 'https://evil.test'], ['{', 400], ['null', 400], ['x'.repeat(50000), 413]]) {
    const { calls, send } = await setup(); assert.equal((await send(data, origin)).status, status); assert.ok(!calls.some(c => c.to.includes('github')));
  }
  const { calls, send } = await setup({ host: 'evil.test' }); assert.equal((await send({})).status, 403); assert.equal(calls.length, 1);
});
test('the trap for robots answers yes and does nothing', async () => { const { calls, send } = await setup(); assert.equal((await send({ website: 'x' })).status, 200); assert.equal(calls.length, 0); });
test('a flood is stopped', async () => { const { send } = await setup(); const s = []; for (let i = 0; i < 12; i++) s.push((await send({})).status); assert.equal(s.filter(x => x === 200).length, 10); assert.equal(s.at(-1), 429); });
test('failures are told', async () => {
  assert.deepEqual(await (await (await setup({ secret: true })).send({})).json(), { error: 'secret' });
  assert.deepEqual(await (await (await setup({ issue: 401 })).send({})).json(), { error: 'inbox-401' });
  assert.equal((await (await setup({ issue: 401 })).send({})).status, 502); assert.equal((await (await setup({ down: true })).send({})).status, 502);
  assert.equal((await (await (await setup({ comment: 500 })).send({ email: 'a@b.fr' })).json()).email, false);
});
test('the browser may ask first', async () => { const { worker } = await setup(); const r = await worker.fetch(new Request('https://r.test', { method: 'OPTIONS' }), env); assert.equal(r.status, 204); assert.equal((await worker.fetch(new Request('https://r.test'), env)).status, 405); });
