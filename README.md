<h1 align="center">Gitularity</h1>
<p align="center">A black hole that eats your GitHub contribution graph.</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/gitularity-dark.svg">
    <img alt="A contribution graph being pulled into a black hole, then thrown back out" src="assets/gitularity-light.svg">
  </picture>
</p>

<p align="center"><a href="https://cosmo-uz.github.io/gitularity/"><b>Feed it your profile →</b></a></p>

Every square is a day of your year. Each one is dropped into a simulated gravity well, stretched, heated and swallowed. The more you contributed, the bigger the hole. Then it all comes back, because tomorrow you'll commit again.

It is one SVG file: no JavaScript, no tracking, no dependencies.

## Put it on your profile

**1.** In your profile repository (the one named after you), add `.github/workflows/gitularity.yml`:

```yaml
name: gitularity
on:
  schedule: [{ cron: "0 4 * * *" }] # every day
  workflow_dispatch:
permissions: { contents: write }
jobs:
  feed:
    runs-on: ubuntu-latest
    steps:
      - uses: cosmo-uz/gitularity@v1
        # with: { disk: quasar }
      - name: Publish to the "gitularity" branch
        working-directory: dist
        env: { TOKEN: "${{ github.token }}" }
        run: |
          git init -q -b gitularity
          git add .
          git -c user.name=gitularity -c user.email=actions@users.noreply.github.com commit -qm "Feed the black hole"
          git push -qf "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY" gitularity
```

**2.** Run it once from the Actions tab.

**3.** Add this to your profile README, with your username in place of `YOU`:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/YOU/YOU/gitularity/gitularity-dark.svg">
  <img alt="A black hole eating my contribution graph" src="https://raw.githubusercontent.com/YOU/YOU/gitularity/gitularity-light.svg">
</picture>
```

The workflow replaces everything on the `gitularity` branch each time it runs, and touches nothing else.

## Or run it yourself

```bash
npx github:cosmo-uz/gitularity YOU
```

This writes `gitularity-dark.svg` and `gitularity-light.svg` to `dist`. Needs Node 20 or newer.

| Option | |
| --- | --- |
| `--disk <name>` | `gargantua` (orange), `quasar` (blue) or `nebula` (pink) |
| `--out <dir>` | where to write the files |
| `--demo` | use a made-up year |

From code:

```js
import { fetchContributions, render } from 'gitularity';

const svg = render(await fetchContributions('YOU'), { theme: 'dark', disk: 'quasar' });
```

## Is the physics real?

Real enough to be fun, not enough to cite.

- **Falling.** Each square follows its own path under [Paczyński–Wiita gravity](https://en.wikipedia.org/wiki/Paczy%C5%84ski%E2%80%93Wiita_potential), a standard shortcut that gives Newton's law an event horizon. Drag from the disk's gas turns the fall into a spiral.
- **Lensing.** The disk is flat. The arch over the top is its far side, seen through the gravitational lens equation. The squares go through the same equation, which is why the graph bulges around the hole.
- **Beaming.** One side of the disk is brighter because it is moving towards you.
- **Bouncing back.** Not physics. Black holes don't do this.

The paths are simulated once, reduced to the few keyframes that matter, and written out as CSS animations. If a visitor prefers reduced motion, they see the plain graph.

## Credits

Inspired by [Platane/snk](https://github.com/Platane/snk), the snake that started it all. MIT licensed.
