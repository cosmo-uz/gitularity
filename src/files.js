// Node-only: write both themes to disk.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { render } from './render.js';

export async function writeSvgs(data, { out, disk, themes = ['dark', 'light'] }) {
  const svgs = themes.map((theme) => [join(out, `gitularity-${theme}.svg`), render(data, { theme, disk })]);
  await mkdir(out, { recursive: true });
  await Promise.all(svgs.map(([path, svg]) => writeFile(path, svg)));
  return svgs.map(([path]) => path);
}
