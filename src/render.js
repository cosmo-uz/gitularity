// Turns a year of contributions into one self-contained, looping, script-free SVG.

import { ROLL, clamp, infall, lens, orbitalSpeed, roll, simplify, smoothstep, toDisk } from './physics.js';
import { random } from './contributions.js';

const WIDTH = 880;
const HEIGHT = 330;
const CX = WIDTH / 2;
const CY = 158;
const CELL = 11;
const STEP = 14;

// The story, in seconds.
const IGNITE = 1.4;
const FEED_MAX = 8; // gravity stops growing here
const GLORY = 2.4; // the hole, fed and alone
const COLLAPSE = 0.45;
const RETURN = 1.9;
const REST = 1.6;

export const THEMES = {
  dark: {
    levels: ['#151b23', '#033a16', '#196c2e', '#2ea043', '#56d364'],
    text: '#9198a1', strong: '#f0f6fc', shadow: '#000', flash: '#fff',
  },
  light: {
    levels: ['#eff2f5', '#aceebb', '#4ac26b', '#2da44e', '#116329'],
    text: '#59636e', strong: '#1f2328', shadow: '#0a0a0f', flash: '#ffd9a0',
  },
};

// Accretion disk colours, from the inner edge outwards.
export const DISKS = {
  gargantua: ['#fff6e0', '#ffd591', '#ff9d3c', '#e2571e', '#7a1d10'],
  quasar: ['#f2fbff', '#a8e4ff', '#4aa8ff', '#3a5bea', '#2a1a7a'],
  nebula: ['#fff0fb', '#ffb3ec', '#f062c8', '#9b3fe0', '#3a1670'],
};

const n1 = (v) => String(Math.round(v * 10) / 10);
const n2 = (v) => String(Math.round(v * 100) / 100).replace(/^(-?)0\./, '$1.');
const escapeXml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function mix(a, b, f) {
  const at = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2]
    .map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * f).toString(16).padStart(2, '0'))
    .join('');
}

function gradientAt(stops, f) {
  const p = clamp(f) * (stops.length - 1);
  const i = Math.min(Math.floor(p), stops.length - 2);
  return mix(stops[i], stops[i + 1], p - i);
}

/** Bigger years make bigger black holes: 22px for a quiet one, 34px for a monstrous one. */
export function shadowRadius(total) {
  return 22 + 12 * clamp((Math.log10(total + 1) - 1.5) / 2.5);
}

/** The black hole a year of `total` contributions creates, as functions of time in seconds. */
export function gravityWell(total) {
  const radius = shadowRadius(total);
  const sizeAt = (t) => smoothstep(IGNITE, IGNITE + 2.2, t);
  return {
    radius,
    gm: 1.5e6,
    sizeAt,
    horizonAt: (t) => 1.12 * radius * sizeAt(t),
    // Gravity fades in, then keeps growing so that even the far corners of the year are doomed.
    massAt: (t) => smoothstep(IGNITE, IGNITE + 3, t) * (1 + 15 * smoothstep(IGNITE + 2, FEED_MAX, t)),
  };
}

function layout(days) {
  const offset = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const weeks = Math.ceil((days.length + offset) / 7);
  const left = CX - (weeks * STEP - (STEP - CELL)) / 2 + CELL / 2;
  const top = CY - (7 * STEP - (STEP - CELL)) / 2 + CELL / 2;
  return days.map((day, i) => {
    const slot = i + offset;
    return { ...day, x: left + Math.floor(slot / 7) * STEP, y: top + (slot % 7) * STEP };
  });
}

/** Follow one square from its place in the graph to the horizon, as seen on screen. */
function trajectory(cell, { gm, radius, massAt, sizeAt, horizonAt }) {
  const [x, y] = toDisk(cell.x - CX, cell.y - CY);
  const path = infall({ x, y, gm, radius, massAt, horizonAt, start: IGNITE });
  const seen = path.map((p) => roll(...lens(p.x, p.y, radius, sizeAt(p.t))));
  let heading = null;
  return path.map((p, i) => {
    const a = seen[Math.max(0, i - 1)];
    const b = seen[Math.min(seen.length - 1, i + 1)];
    const speed = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (speed > 0.02) {
      let next = Math.atan2(b[1] - a[1], b[0] - a[0]);
      // A stretched square looks the same upside down, so unwrap modulo half a turn.
      if (heading === null) next -= Math.PI * Math.round(next / Math.PI);
      else next -= Math.PI * Math.round((next - heading) / Math.PI);
      heading = next;
    }
    const size = radius * sizeAt(p.t);
    const near = size / Math.max(p.r, 1e-3); // one square sits dead centre
    const tide = clamp(2.6 * near ** 2.2, 0, 1); // spaghettification
    const align = smoothstep(0.02, 0.3, tide);
    const fade = size ? smoothstep(1.12, 1.7, p.r / size) : 1;
    return {
      t: p.t,
      x: CX + seen[i][0],
      y: CY + seen[i][1],
      angle: ((heading ?? 0) * align * 180) / Math.PI,
      sx: (1 + 1.5 * tide) * (0.35 + 0.65 * fade),
      sy: (1 - 0.72 * tide) * (0.35 + 0.65 * fade),
      opacity: fade,
      heat: smoothstep(0.12, 0.6, near),
    };
  });
}

/**
 * Render the animation.
 *
 * @param {{ user: string, days: { date: string, count: number, level: number }[] }} data
 * @param {{ theme?: 'dark'|'light', disk?: keyof DISKS, freeze?: number }} [options]
 *   `freeze` stops the clock at that many seconds, for stills.
 */
export function render(data, { theme = 'dark', disk = 'gargantua', freeze } = {}) {
  const colors = THEMES[theme];
  const glow = DISKS[disk];
  if (!colors) throw new Error(`Unknown theme "${theme}" (try ${Object.keys(THEMES).join(', ')})`);
  if (!glow) throw new Error(`Unknown disk "${disk}" (try ${Object.keys(DISKS).join(', ')})`);
  if (!data.days?.length) throw new Error('No contribution days to render');

  const total = data.days.reduce((sum, d) => sum + d.count, 0);
  const well = gravityWell(total);
  const { gm, radius } = well;

  const cells = layout(data.days).map((cell) => ({ ...cell, path: trajectory(cell, well) }));
  const fed = Math.max(...cells.map((c) => c.path.at(-1).t));
  const bang = fed + GLORY + COLLAPSE;
  const duration = bang + RETURN + REST;
  const pct = (t) => `${n2((clamp(t, 0, duration) / duration) * 100)}%`;

  const css = [];
  const body = [];
  const animate = (id, frames, extra = '') => {
    css.push(`@keyframes ${id}{${frames.map(([t, rule]) => `${pct(t)}{${rule}}`).join('')}}`);
    css.push(`#${id}{animation-name:${id}${extra}}`);
  };

  // --- the contribution graph -------------------------------------------------------------
  cells.forEach((cell, i) => {
    const id = `c${i}`;
    const base = colors.levels[cell.level] ?? colors.levels[0];
    const bright = cell.level > 0;
    const ember = bright ? mix(base, glow[2], 0.85) : mix(base, glow[3], 0.45);
    const hot = bright ? glow[1] : mix(base, glow[2], 0.6);
    const at = (x, y) => `translate:${n1(x)}px ${n1(y)}px`;
    const frames = new Map();
    const add = (t, rule) => frames.set(t, frames.has(t) ? `${frames.get(t)};${rule}` : rule);

    // Position, spin and stretch change at very different rates, so each gets its own keyframes.
    const channel = (pick, tolerance, rule) => {
      for (const [t, ...v] of simplify(cell.path.map((p) => [p.t, ...pick(p)]), tolerance)) add(t, rule(...v));
    };
    const home = at(cell.x, cell.y);
    add(0, `${home};rotate:0deg;scale:1;opacity:1;fill:${base}`);
    channel((p) => [p.x, p.y], bright ? 0.6 : 1, at);
    channel((p) => [p.angle], bright ? 5 : 9, (v) => `rotate:${Math.round(v)}deg`);
    channel((p) => [p.sx, p.sy], bright ? 0.07 : 0.12, (x, y) => `scale:${n2(x)} ${n2(y)}`);
    const when = (f) => cell.path.find((p) => p.heat >= f)?.t ?? cell.path.at(-1).t;
    const end = cell.path.at(-1).t;
    add(Math.min(when(0.02), end - 0.03), `fill:${base}`);
    add(Math.min(when(0.5), end - 0.02), `fill:${ember}`);
    add(Math.min(when(0.95), end - 0.01), `fill:${hot}`);
    const fading = cell.path.find((p) => p.opacity < 0.98)?.t ?? end;
    add(Math.min(fading, end - 0.005), 'opacity:1');
    add(end, 'opacity:0');

    // The bang: everything is thrown back out to where it came from.
    const far = Math.hypot(cell.x - CX, cell.y - CY) / 380;
    const out = bang + 0.12 * far;
    add(out - 0.02, `${at(CX, CY)};rotate:0deg;scale:.1;opacity:0;fill:${glow[0]}`);
    add(out, `${at(CX, CY)};scale:.6;opacity:1;fill:${glow[0]};animation-timing-function:cubic-bezier(.12,.9,.25,1.04)`);
    add(out + 0.75 + 0.7 * far, `${home};scale:1;fill:${mix(base, glow[1], 0.35)}`);
    add(duration, `${home};rotate:0deg;scale:1;opacity:1;fill:${base}`);

    animate(id, [...frames].sort((a, b) => a[0] - b[0]));
    body.push(`<rect id="${id}" class="c" x="${-CELL / 2}" y="${-CELL / 2}" width="${CELL}" height="${CELL}" rx="2" fill="${base}" style="${home}"/>`);
  });

  // --- the accretion disk -----------------------------------------------------------------
  const rnd = random(total + 1);
  const inner = 1.5 * radius;
  const outer = 4.6 * radius;
  const orbit = (a) => {
    let d = '';
    for (let k = 0; k < 64; k++) {
      const phi = (k / 64) * 2 * Math.PI;
      const [x, y] = lens(a * Math.cos(phi), a * Math.sin(phi), radius);
      d += `${k ? 'L' : 'M'}${n1(x)} ${n1(y)}`;
    }
    return `${d}Z`;
  };
  // Doppler beaming: the side spinning towards us is brighter than the side spinning away.
  const defs = [];
  const RINGS = 28;
  let rings = '';
  for (let i = 0; i < RINGS; i++) {
    const f = i / (RINGS - 1);
    const a = inner + (outer - inner) * f ** 1.15;
    const color = gradientAt(glow, f * 0.95);
    const strength = (1 - f) ** 0.75;
    defs.push(
      `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${n1(-a)}" x2="${n1(a)}" y1="0" y2="0">` +
      `<stop stop-color="${mix(color, glow[0], 0.45 * (1 - f))}" stop-opacity="${n2(0.25 + 0.75 * strength)}"/>` +
      `<stop offset=".5" stop-color="${color}" stop-opacity="${n2(0.12 + 0.6 * strength)}"/>` +
      `<stop offset="1" stop-color="${gradientAt(glow, f * 0.7 + 0.3)}" stop-opacity="${n2(0.06 + 0.3 * strength)}"/></linearGradient>`,
    );
    const d = orbit(a);
    const dashes = [];
    for (let left = 100; left > 0;) {
      const on = Math.min(left, 4 + rnd() * 20);
      const off = Math.min(left - on, 1 + rnd() * (4 + 9 * f));
      dashes.push(n1(on), n1(off));
      left -= on + off;
    }
    const period = (2 * Math.PI * a) / orbitalSpeed(a, gm * 1.6, radius);
    const w = ((outer - inner) / RINGS) * 0.62;
    rings +=
      `<path d="${d}" stroke="url(#g${i})" stroke-width="${n1(w * 2.4)}" opacity=".5"/>` +
      `<path d="${d}" stroke="url(#g${i})" stroke-width="${n1(w)}" pathLength="100" stroke-dasharray="${dashes.join(' ')}" class="o" style="animation-duration:${n2(period)}s"/>`;
  }

  // The hole swells with every contribution it swallows.
  const order = [...cells].sort((a, b) => a.path.at(-1).t - b.path.at(-1).t);
  const growth = [];
  let eaten = 0;
  order.forEach((cell, i) => {
    eaten += cell.count;
    if (i % 24 === 0 || i === order.length - 1) {
      growth.push([cell.path.at(-1).t, total ? eaten / total : (i + 1) / order.length, eaten]);
    }
  });
  const peak = fed + GLORY;
  const grow = (from) => [
    [0, 'transform:scale(0)'],
    [IGNITE, 'transform:scale(0)'],
    [IGNITE + 0.5, `transform:scale(${n2(from)})`],
    ...growth.map(([t, f]) => [Math.max(t, IGNITE + 0.6), `transform:scale(${n2(from + (1 - from) * Math.sqrt(f))})`]),
    [peak, 'transform:scale(1);animation-timing-function:cubic-bezier(.7,0,1,.6)'],
    [bang, 'transform:scale(0)'],
    [duration, 'transform:scale(0)'],
  ];
  animate('hole', grow(0.35));
  animate('disk', [
    [0, 'opacity:0'],
    [IGNITE + 0.4, 'opacity:0'],
    ...growth.map(([t, f]) => [Math.max(t, IGNITE + 0.6), `opacity:${n2(0.15 + 0.85 * f)}`]),
    [bang, 'opacity:1'],
    [bang + 0.01, 'opacity:0'],
    [duration, 'opacity:0'],
  ]);
  animate('flash', [
    [0, 'opacity:0;transform:scale(.1)'],
    [bang - 0.08, 'opacity:0;transform:scale(.1)'],
    [bang, 'opacity:1;transform:scale(.5);animation-timing-function:ease-out'],
    [bang + 0.7, 'opacity:0;transform:scale(1.6)'],
    [duration, 'opacity:0;transform:scale(1.6)'],
  ]);
  animate('wave', [
    [0, 'opacity:0;transform:scale(.02)'],
    [bang - 0.02, 'opacity:0;transform:scale(.02)'],
    [bang, 'opacity:.9;transform:scale(.02);animation-timing-function:cubic-bezier(.1,.7,.3,1)'],
    [bang + 1.3, 'opacity:0;transform:scale(1)'],
    [duration, 'opacity:0;transform:scale(1)'],
  ]);

  // --- the caption ------------------------------------------------------------------------
  const fmt = (v) => v.toLocaleString('en-US');
  const label = `${fmt(total)} contribution${total === 1 ? '' : 's'} in the last year`;
  const captions = [];
  const caption = (id, text, spans) => {
    const frames = [[0, `opacity:${spans[0][0] === 0 ? 1 : 0}`]];
    for (const [from, to] of spans) {
      if (from > 0) frames.push([from, 'opacity:1']);
      if (to < duration) frames.push([to, 'opacity:0']);
    }
    animate(id, frames, ';animation-timing-function:step-end');
    captions.push(`<text id="${id}" class="t" x="${CX}" y="${HEIGHT - 14}"${id === 't' ? '' : ' opacity="0"'}>${text}</text>`);
  };
  const gone = 'past the event horizon';
  const first = Math.max(growth[0][0], IGNITE + 0.3);
  caption('t', escapeXml(label), [[0, first], [bang, duration]]);
  growth.forEach(([t, , count], i) => {
    const from = i === 0 ? first : Math.max(t, first);
    const to = i === growth.length - 1 ? bang : Math.max(growth[i + 1][0], first);
    if (to - from > 0.01) caption(`t${i}`, `<tspan class="n">${fmt(count)}</tspan> ${gone}`, [[from, to]]);
  });

  const clock = freeze === undefined ? '' : `*{animation-play-state:paused!important;animation-delay:-${n2(freeze)}s!important}`;
  const style =
    `.c,#hole,#disk,#flash,#wave,.t{animation:${n2(duration)}s linear infinite}` +
    '.o{animation:o linear infinite}@keyframes o{to{stroke-dashoffset:-100}}' +
    `.t{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;fill:${colors.text};text-anchor:middle}` +
    `.n{fill:${colors.strong};font-weight:600}` +
    css.join('') + clock +
    '@media(prefers-reduced-motion:reduce){*{animation:none!important}}';

  const who = escapeXml(data.user);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-labelledby="title">` +
    `<title id="title">A black hole eating ${who}'s GitHub contribution graph: ${escapeXml(label)}</title>` +
    `<style>${style}</style><defs>${defs.join('')}` +
    `<radialGradient id="halo"><stop offset=".12" stop-color="${glow[2]}" stop-opacity=".42"/><stop offset=".45" stop-color="${glow[3]}" stop-opacity=".13"/><stop offset="1" stop-color="${glow[4]}" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="burst"><stop stop-color="${colors.flash}"/><stop offset=".25" stop-color="${glow[1]}" stop-opacity=".9"/><stop offset="1" stop-color="${glow[2]}" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="photon"><stop stop-color="${glow[0]}"/><stop offset="1" stop-color="${glow[2]}" stop-opacity=".55"/></linearGradient></defs>` +
    `<g transform="translate(${CX} ${CY}) rotate(${n1((ROLL * 180) / Math.PI)})" fill="none"><g id="hole" transform="scale(0)">` +
    `<g opacity="1"><circle r="${n1(radius * 5)}" fill="url(#halo)"/></g>` +
    `<circle r="${n1(radius)}" fill="${colors.shadow}"/>` +
    // Light that looped under the hole: the faint second image of the disk, then the photon ring.
    `<circle r="${n1(radius * 1.2)}" stroke="url(#photon)" stroke-width="${n1(radius * 0.26)}" opacity=".28"/>` +
    `<circle r="${n1(radius * 1.04)}" stroke="url(#photon)" stroke-width="1.8"/>` +
    `<g id="disk" opacity="0">${rings}</g></g></g>` +
    `<g>${body.join('')}</g>` +
    `<g transform="translate(${CX} ${CY})" fill="none"><circle id="flash" r="150" fill="url(#burst)" opacity="0"/>` +
    `<circle id="wave" r="430" stroke="${glow[1]}" stroke-width="3" opacity="0"/></g>` +
    `${captions.join('')}</svg>\n`
  );
}
