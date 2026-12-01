# Narsil

Narsil is a visual music workstation over [Strudel](https://strudel.cc), built with the owner's Covi-pi-1
Design system. You build sound the way the NetBeans form designer built Java Swing screens: pick pieces from a
palette, nest them into a tree, edit their properties with hardware-style controls, and the Strudel code is
generated and always visible on the black OLED screen, next to a live scope. A live microphone with a
Meet-style device picker lets the owner sing over the patterns.

Status: work in progress. The current page (`src/App.vue`) is a preview with a small Web Audio engine
(`src/audio/engine.js`) and a code generator for the sequencer (`src/codegen.js`). Strudel becomes the real
engine in Phase 0 of the plan.

- Live, tailnet-only: https://narsil.covilabs.com (hosting: `services/narsil.yaml` in coviyarce/infra-repo).
- Build: `npm install && npm run build`. Publish: `npm run publish` (runs `scripts/publish-preview.sh narsil dist`).
- Node in the ci pod: `export PATH=$HOME/.local/share/node/current/bin:$PATH`.

Strudel is AGPL-3.0-or-later; once Narsil bundles Strudel packages it must offer its source to anyone it is
served to. Covi-pi-1 Design is CC BY 4.0.
