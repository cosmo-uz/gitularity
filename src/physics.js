// The physics. Works in "disk space": a flat plane, seen almost edge-on, with the
// black hole at the origin. Everything here is plain math, so it runs in Node and browsers.

/** How flat the accretion disk looks (1 = seen from above, 0 = edge-on). */
export const TILT = 0.2;
/** Roll of the whole system on screen, in radians. */
export const ROLL = (-9 * Math.PI) / 180;

const COS = Math.cos(ROLL);
const SIN = Math.sin(ROLL);

const LENS_STRENGTH = 1.25;
const LENS_REACH = 2.5; // in shadow radii; beyond this, extra distance stops adding deflection
const DRAG = 1;

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Screen offset from the hole -> position on the disk plane. */
export function toDisk(dx, dy) {
  return [dx * COS + dy * SIN, (-dx * SIN + dy * COS) / TILT];
}

/**
 * Position on the disk plane -> un-rolled screen offset, as bent by gravity.
 *
 * Light from anything *behind* the hole is deflected on its way to us, so we see it pushed
 * outwards. This is the point-lens equation, r = (b + sqrt(b^2 + 4E^2)) / 2, with an Einstein
 * radius E that grows with the distance behind the lens. It is what makes the far side of the
 * disk appear to arch over the top of the shadow.
 */
export function lens(x, y, radius, mass = 1) {
  const sy = y * TILT;
  if (y >= 0 || mass <= 0) return [x, sy];
  const depth = -y / (1 - y / (LENS_REACH * radius));
  const einstein2 = LENS_STRENGTH * mass * depth * radius;
  const b = Math.hypot(x, sy) || 1e-6;
  const seen = (b + Math.sqrt(b * b + 4 * einstein2)) / 2;
  return [(x / b) * seen, (sy / b) * seen];
}

/** Undo the un-rolling: rotate an un-rolled offset onto the real screen. */
export function roll(x, y) {
  return [x * COS - y * SIN, x * SIN + y * COS];
}

/** Paczynski-Wiita pseudo-Newtonian gravity: Newton plus an event horizon. */
export function gravity(r, gm, radius) {
  const d = Math.max(r - radius * 0.5, radius * 0.25);
  return gm / (d * d);
}

export function orbitalSpeed(r, gm, radius) {
  return Math.sqrt(gravity(r, gm, radius) * r);
}

/**
 * Drop one particle from rest and follow it until it crosses the horizon.
 * `massAt(t)` and `horizonAt(t)` let the hole switch on gradually. Returns samples `{t, x, y, r}` in disk space.
 */
export function infall({ x, y, gm, radius, massAt, horizonAt, start, fps = 60, limit = 30 }) {
  const samples = [];
  const steps = 4;
  const dt = 1 / (fps * steps);
  let vx = 0;
  let vy = 0;
  let t = start;
  for (let frame = 0; frame < limit * fps; frame++) {
    const r = Math.hypot(x, y);
    samples.push({ t, x, y, r });
    if (r <= horizonAt(t)) break;
    for (let s = 0; s < steps; s++) {
      const d = Math.max(Math.hypot(x, y), 1e-6);
      const g = gm * massAt(t);
      const a = gravity(d, g, radius);
      // Disk gas drags everything towards a slightly sub-Keplerian orbit, which both
      // spins the squares up and bleeds off the energy that would keep them out.
      const flow = 0.62 * orbitalSpeed(d, g, radius);
      const ax = (-x / d) * a - DRAG * (vx - (-y / d) * flow);
      const ay = (-y / d) * a - DRAG * (vy - (x / d) * flow);
      vx += ax * dt;
      vy += ay * dt;
      x += vx * dt;
      y += vy * dt;
      t += dt;
      if (Math.hypot(x, y) <= horizonAt(t)) break;
    }
  }
  return samples;
}

/**
 * Ramer-Douglas-Peucker over time: keep only the samples a renderer needs so that straight
 * interpolation between them stays within `tolerance` of the simulated motion.
 * Each point is an array whose first entry is time.
 */
export function simplify(points, tolerance) {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const A = points[a];
    const B = points[b];
    let worst = tolerance;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const P = points[i];
      const f = (P[0] - A[0]) / (B[0] - A[0]);
      let sum = 0;
      for (let k = 1; k < P.length; k++) {
        const e = P[k] - (A[k] + (B[k] - A[k]) * f);
        sum += e * e;
      }
      const err = Math.sqrt(sum);
      if (err > worst) {
        worst = err;
        index = i;
      }
    }
    if (index > 0) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
