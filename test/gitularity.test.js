import test from 'node:test';
import assert from 'node:assert/strict';
import { DISKS, demoContributions, fetchContributions, parseContributionsHtml, render, shadowRadius } from '../src/index.js';
import { gravityWell } from '../src/render.js';
import { infall, lens, roll, simplify, toDisk, TILT } from '../src/physics.js';

const year = (count, level) => demoContributions().days.map((d) => ({ ...d, count, level }));

/** Every tag closed in order, no stray markup: enough to catch a broken SVG. */
function assertWellFormed(svg) {
  const stack = [];
  for (const [, close, name, selfClose] of svg.matchAll(/<(\/?)([a-zA-Z]+)(?:\s[^<>]*?)?(\/?)>/g)) {
    if (close) assert.equal(stack.pop(), name);
    else if (!selfClose) stack.push(name);
  }
  assert.deepEqual(stack, []);
  const junk = /.{0,40}(?:NaN|Infinity|undefined|null)/.exec(svg);
  assert.equal(junk, null, `junk in SVG: ${junk?.[0]}`);
}

test('renders every theme and disk as a well-formed, script-free SVG', () => {
  for (const theme of ['dark', 'light']) {
    for (const disk of Object.keys(DISKS)) {
      const svg = render(demoContributions(), { theme, disk });
      assertWellFormed(svg);
      assert.doesNotMatch(svg, /<script|href=|url\((?!#)/, 'must not load or run anything');
    }
  }
});

test('survives unusual years', () => {
  for (const days of [year(0, 0), year(500, 4), demoContributions().days.slice(0, 1), demoContributions().days.slice(100, 130)]) {
    assertWellFormed(render({ user: 'x', days }));
  }
  assert.throws(() => render({ user: 'x', days: [] }), /No contribution days/);
});

test('every square falls in, comes back, and has keyframes in order', () => {
  const data = demoContributions();
  const svg = render(data);
  const blocks = [...svg.matchAll(/@keyframes c\d+\{((?:[\d.]+%\{[^}]*\})+)\}/g)];
  assert.equal(blocks.length, data.days.length);
  for (const [, block] of blocks) {
    const frames = [...block.matchAll(/([\d.]+)%\{([^}]*)\}/g)];
    const times = frames.map((f) => Number(f[1]));
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
    assert.equal(times[0], 0);
    assert.equal(times.at(-1), 100);
    const where = (f) => /translate:([^;]*)/.exec(f[2])[1];
    assert.equal(where(frames[0]), where(frames.at(-1)), 'the loop must close');
    assert.ok(frames.some((f) => f[2].includes('opacity:0')));
  }
});

test('the counter ends on the real total and the output is reproducible', () => {
  const data = demoContributions();
  const total = data.days.reduce((s, d) => s + d.count, 0).toLocaleString('en-US');
  const svg = render(data);
  assert.ok(svg.includes(`${total} contributions in the last year`));
  assert.ok(svg.includes(`>${total}</tspan> past the event horizon`));
  assert.equal(svg, render(demoContributions()));
});

test('escapes the username', () => {
  assertWellFormed(render({ user: '"><script>', days: demoContributions().days }));
});

test('respects reduced motion', () => {
  assert.match(render(demoContributions()), /prefers-reduced-motion:reduce\)\{\*\{animation:none!important/);
});

test('bigger years make bigger black holes', () => {
  assert.ok(shadowRadius(0) < shadowRadius(500) && shadowRadius(500) < shadowRadius(9000));
});

test('light from behind clears the shadow; light from in front is not bent', () => {
  for (const a of [1.5, 2, 3, 4.6]) {
    const [x, y] = lens(0, -a * 30, 30);
    assert.ok(Math.hypot(x, y) > 30, `ring at ${a} radii is hidden`);
  }
  assert.deepEqual(lens(12, 40, 30), [12, 40 * TILT]);
});

test('disk and screen coordinates round-trip', () => {
  const [x, y] = toDisk(120, -35);
  const [sx, sy] = roll(x, y * TILT);
  assert.ok(Math.abs(sx - 120) < 1e-9 && Math.abs(sy + 35) < 1e-9);
});

test('nothing escapes, from anywhere on the graph, whatever the size of the hole', () => {
  for (const total of [0, 1e6]) {
    const well = gravityWell(total);
    for (let dx = -378; dx <= 378; dx += 42) {
      for (const dy of [-42, 0, 42]) {
        const [x, y] = toDisk(dx, dy);
        const last = infall({ ...well, x, y, start: 1.4 }).at(-1);
        assert.ok(last.r <= well.horizonAt(last.t), `(${dx}, ${dy}) is still out at ${last.r}`);
        assert.ok(last.t < 16, `(${dx}, ${dy}) takes ${last.t}s`);
      }
    }
  }
});

test('simplify stays within tolerance', () => {
  const points = Array.from({ length: 200 }, (_, i) => [i, 50 * Math.sin(i / 15), 50 * Math.cos(i / 15)]);
  const kept = simplify(points, 1);
  assert.ok(kept.length < 60);
  for (const [t, x, y] of points) {
    const j = Math.max(1, kept.findIndex((k) => k[0] >= t));
    const [a, b] = [kept[j - 1], kept[j]];
    const f = (t - a[0]) / (b[0] - a[0]);
    assert.ok(Math.hypot(x - (a[1] + (b[1] - a[1]) * f), y - (a[2] + (b[2] - a[2]) * f)) <= 1 + 1e-9);
  }
});

test("parses GitHub's calendar markup", () => {
  const html = `
    <td data-ix="1" data-date="2026-01-11" id="d-0-1" data-level="4" class="ContributionCalendar-day"></td>
    <tool-tip id="t1" for="d-0-1" class="sr-only">1,204 contributions on January 11th.</tool-tip>
    <td data-ix="0" data-date="2026-01-04" id="d-0-0" data-level="0" class="ContributionCalendar-day"></td>
    <tool-tip id="t0" for="d-0-0" class="sr-only">No contributions on January 4th.</tool-tip>`;
  assert.deepEqual(parseContributionsHtml(html), [
    { date: '2026-01-04', level: 0, count: 0 },
    { date: '2026-01-11', level: 4, count: 1204 },
  ]);
});

test('rejects names that are not GitHub usernames before making a request', async () => {
  for (const bad of ['', '../x', 'a b', '-a', 'a'.repeat(41)]) {
    await assert.rejects(fetchContributions(bad), /not a valid GitHub username/);
  }
});

test('reads the GraphQL API when given a token', async (t) => {
  const day = { date: '2026-01-04', contributionCount: 9, contributionLevel: 'THIRD_QUARTILE' };
  const calendar = { weeks: [{ contributionDays: [day] }] };
  let reply = { data: { user: { contributionsCollection: { contributionCalendar: calendar } } } };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, init]);
    return Response.json(reply);
  });
  assert.deepEqual(await fetchContributions('someone', { token: 'abc' }), {
    user: 'someone', days: [{ date: '2026-01-04', count: 9, level: 3 }],
  });
  assert.equal(calls[0][0], 'https://api.github.com/graphql');
  assert.equal(calls[0][1].headers.authorization, 'bearer abc');
  assert.deepEqual(JSON.parse(calls[0][1].body).variables, { login: 'someone' });

  reply = { data: { user: null }, errors: [{ message: 'Could not resolve to a User' }] };
  await assert.rejects(fetchContributions('someone', { token: 'abc' }), /Could not resolve/);
});
