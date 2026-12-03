# Hosting Narsil

Narsil is a static site: `npm run build` produces `dist/`, and any web server can serve it. The only extra piece is the
sample library, which is served from the same origin under `/samples/`. Nothing else is requested from other sites in
the public build (the documentation links go to strudel.cc when you click them).

## Two builds

| Build | Command | Output | Samples it loads |
| --- | --- | --- | --- |
| Full | `npm run build` | `dist/` | every pack of the 0.1 tier, including packs without a clear licence |
| Public | `npm run build:public` | `dist-public/` | only the packs marked `"public": true` in `samples/manifest.json` |

The public build sets `VITE_NARSIL_PUBLIC=1`. Besides loading fewer packs, it hides the 909 and 808 kick snippets and
the Roland kits (they come from a pack without a licence), lists only the public packs in About, and links the
documentation straight to strudel.cc. Serve a public build only with the public packs: a build and its samples have to
match.

## The sample library

Build it with the mirror script, which fetches each pack at the commit pinned in `samples/manifest.json` and writes a
`strudel.json` map per pack:

```bash
scripts/mirror-samples.sh /tmp/narsil-samples --public     # the clearly licensed packs only (about 67 MB)
scripts/mirror-samples.sh /tmp/narsil-samples              # every pack of the 0.1 tier
scripts/mirror-samples.sh --list --tier all --public       # what would be built, with sizes
```

The script needs git, python3 and network access to GitHub, and it only writes into the directory you give it.
Running it again skips packs that did not change. The layout is `<dest>/<id>/strudel.json` plus the audio; the maps
use `/samples/<id>/` as their base, so the directory must be served at `/samples/` of the same origin (use
`--url-prefix` for anything else).

## Web server

Serve the build directory as the site root and the sample directory at `/samples/`. For nginx:

```nginx
location /samples/ {
  alias /path/to/samples/;
  add_header Cache-Control "public, max-age=604800";
  add_header X-Content-Type-Options nosniff always;
}
```

Samples are pinned by commit, so a long cache is safe. Because the samples are on the same origin, no CORS headers are
needed. Audio and the Web Audio API need no special headers; the site works over plain HTTPS.

## Access control

Narsil has no accounts. If the site should not be open to everyone, put the access control in front of it (a reverse
proxy, a tunnel with an access policy, and so on). The app itself stores only the current project in the browser's
`localStorage` and sends nothing anywhere.

## Source offer

Narsil bundles Strudel, which is AGPL-3.0-or-later, so Narsil's own code is AGPL-3.0-or-later too (see `LICENSE`). Anyone
who uses a hosted copy must be able to get the source of the version they are running. The About dialog links
https://github.com/coviyarce/narsil. If you host a modified copy, change `SOURCE_URL` in
`src/components/project/NsAbout.vue` to where your source is.

## Publishing from this repository

`npm run publish` and `npm run publish:public` build and hand the result to the author's own hosting script; they only
work on the author's machine. Anyone else uses the build commands above and copies the output.
