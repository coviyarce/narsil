# Narsil

Narsil is a visual music workstation over [Strudel](https://strudel.cc). You build sound the way a form designer builds
a screen: pick pieces from a palette, nest them into a tree, edit their properties with hardware-style controls, and
the Strudel code is generated and always visible on a black OLED screen, next to a live scope. A live microphone with
a device picker lets you sing over the patterns. The code is always yours to copy and read.

Status: work in progress. The real app lives in `src/` and is served at `/app/`; `src/App.vue` is a small landing page.

## Run it

```bash
npm ci
npm run dev          # development server
npm test             # unit and component tests
npm run typecheck
npm run build        # full build into dist/
npm run build:public # public build into dist-public/ (only clearly licensed samples)
```

You need a current Node.js. The app plays samples from `/samples/` on the same origin; see [docs/HOSTING.md](docs/HOSTING.md)
for how to build that library with `scripts/mirror-samples.sh` and how to serve it. Without it Narsil still runs, but
drums and piano are silent.

## Samples and licences

Narsil ships no audio. The mirror script downloads free sample packs at pinned commits, and
[LICENCES.md](LICENCES.md) records the licence of each one. The public build loads only packs with a clear licence:
uzu-drumkit, switchangel pad and breaks (Unlicense), the Sonic Pi samples and the Meadowlark kicks (CC0), and the
Salamander Grand Piano (CC BY 3.0, credited in the About dialog). Licences per pack are in [LICENCES.md](LICENCES.md).

## Licence

Narsil's own code is licensed under the GNU Affero General Public License, version 3 or later (AGPL-3.0-or-later);
see [LICENSE](LICENSE). It has to be, because Narsil bundles Strudel, which is AGPL-3.0-or-later. If you run a
modified copy as a service, you must offer your users its source.

The interface is built with the [Covi-pi-1 Design system](https://coviyarce.github.io/covi-pi-1/) by Luis Carlos
Covilla Yarce, CC BY 4.0 (a copy of the package used is in `vendor/`).

Design notes are in `docs/` (lifecycle, research, Phase 0 notes). The internal planning documents that some code comments cite (PLAN.md, NOTES-UX.md, SAMPLES.md) are kept privately; the comments describe the behaviour well enough on their own.
