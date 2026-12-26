#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { DISKS, demoContributions, fetchContributions } from '../src/index.js';
import { writeSvgs } from '../src/files.js';

const HELP = `
  Feed a GitHub contribution graph to a black hole.

  Usage
    gitularity <username> [options]

  Options
    -o, --out <dir>    where to write the SVGs   (default: dist)
    -d, --disk <name>  ${Object.keys(DISKS).join(' | ')}   (default: gargantua)
        --demo         use a made-up year instead of a real one
    -h, --help         show this

  Set GITHUB_TOKEN to use the GraphQL API instead of the public profile page.
`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o', default: 'dist' },
      disk: { type: 'string', short: 'd', default: 'gargantua' },
      demo: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [user] = positionals;
  if (values.help || (!user && !values.demo)) {
    console.log(HELP);
    process.exitCode = values.help ? 0 : 1;
  } else {
    const data = values.demo
      ? demoContributions()
      : await fetchContributions(user, { token: process.env.GITHUB_TOKEN });
    const total = data.days.reduce((sum, d) => sum + d.count, 0);
    const paths = await writeSvgs(data, values);
    console.log(`${total.toLocaleString('en-US')} contributions crossed the event horizon.`);
    for (const path of paths) console.log(`  ${path}`);
  }
} catch (error) {
  console.error(`gitularity: ${error.message}`);
  process.exitCode = 1;
}
