// Entry point for the GitHub Action (see action.yml). No dependencies, so no bundling step.
import { fetchContributions } from '../src/index.js';
import { writeSvgs } from '../src/files.js';

const input = (name) => process.env[`INPUT_${name.toUpperCase()}`]?.trim() || undefined;

try {
  const data = await fetchContributions(input('user'), { token: input('token') });
  const paths = await writeSvgs(data, { out: input('out') ?? 'dist', disk: input('disk') });
  console.log(`Wrote ${paths.join(' and ')}`);
} catch (error) {
  console.log(`::error::${error.message}`);
  process.exitCode = 1;
}
