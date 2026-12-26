// Getting contribution data. Every source resolves to `{ user, days: [{ date, count, level }] }`.

const USERNAME = /^[a-z\d](?:[a-z\d]|[-_](?=[a-z\d])){0,38}$/i;

export function assertUsername(user) {
  if (!USERNAME.test(user ?? '')) throw new Error(`"${user}" is not a valid GitHub username`);
  return user;
}

/** Parse the HTML fragment GitHub serves at /users/:name/contributions. No token needed. */
export function parseContributionsHtml(html) {
  const counts = new Map();
  for (const [, id, text] of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)</g)) {
    const n = /^\s*([\d,]+) contribution/.exec(text);
    counts.set(id, n ? Number(n[1].replaceAll(',', '')) : 0);
  }
  const days = [];
  for (const [tag] of html.matchAll(/<td[^>]*\bdata-date="[^>]*>/g)) {
    const attr = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
    days.push({
      date: attr('data-date'),
      level: Number(attr('data-level') ?? 0),
      count: counts.get(attr('id')) ?? 0,
    });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

const LEVELS = {
  NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4,
};

async function fromGraphql(user, token) {
  const query = `query($login: String!) { user(login: $login) { contributionsCollection {
    contributionCalendar { weeks { contributionDays { date contributionCount contributionLevel } } }
  } } }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'gitularity' },
    body: JSON.stringify({ query, variables: { login: user } }),
  });
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}`);
  const { data, errors } = await res.json();
  if (!data?.user) throw new Error(errors?.[0]?.message ?? `No GitHub user named "${user}"`);
  return data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS[d.contributionLevel] ?? 0 }));
}

async function fromHtml(user) {
  const res = await fetch(`https://github.com/users/${user}/contributions`, {
    headers: { 'user-agent': 'gitularity' },
  });
  if (res.status === 404) throw new Error(`No GitHub user named "${user}"`);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const days = parseContributionsHtml(await res.text());
  if (!days.length) throw new Error('GitHub returned no contribution calendar (has the page changed?)');
  return days;
}

/** Fetch the last year of contributions. Uses the GraphQL API when given a token. */
export async function fetchContributions(user, { token } = {}) {
  assertUsername(user);
  return { user, days: token ? await fromGraphql(user, token) : await fromHtml(user) };
}

/** Small seedable PRNG (mulberry32), so output is reproducible. */
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A plausible, entirely fictional year of work. */
export function demoContributions(seed = 7) {
  const rnd = random(seed);
  const start = Date.UTC(2026, 0, 4); // a Sunday
  const days = [];
  for (let i = 0; i < 53 * 7 - 3; i++) {
    const weekend = i % 7 === 0 || i % 7 === 6;
    const season = 0.5 + 0.5 * Math.sin(i / 23 + seed) * Math.cos(i / 61);
    const busy = rnd() < (weekend ? 0.3 : 0.86) * (0.35 + season);
    const count = busy ? 1 + Math.floor(rnd() ** 2 * 22 * (0.3 + season)) : 0;
    const level = count === 0 ? 0 : count < 4 ? 1 : count < 8 ? 2 : count < 13 ? 3 : 4;
    days.push({ date: new Date(start + i * 864e5).toISOString().slice(0, 10), count, level });
  }
  return { user: 'demo', days };
}
