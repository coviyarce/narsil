# Sample licences

Narsil mirrors free sample packs onto the owner's own server (decision 4 in PLAN.md). This file records, for each
pack, where it came from, the exact commit that is mirrored, and the licence text found. It is generated from
research on 2026-12-02 and kept next to `samples/manifest.json`, which holds the same data in machine form.
`scripts/mirror-samples.sh` copies this file to `samples/LICENCES.md` on the share and writes a `LICENCE.txt` into
every pack directory.

Two classes:

- **Clear licence.** A licence file, or an explicit licence statement from the author, that allows copying and
  redistribution. Credit lines are required where noted and are printed in the About dialog.
- **No licence stated (private use only).** The source says nothing, or only says the files are free to download.
  A mirror is a copy on a server, so these packs are never part of the public build (`"public": false` in
  `samples/manifest.json`). **Resolve each one before it can be added to it** (see "The public build" below).

## Clear licence

### uzu-drumkit (Unlicense)

- Source: https://github.com/tidalcycles/uzu-drumkit, commit `2f3e05c70ab4d73ad053a1467adec89bd27377a0`
- Licence file `LICENSE`: "This is free and unencumbered software released into the public domain."
- Credit (courtesy): samples by mot4i, Switch Angel and Ludens.

### switchangel/pad and switchangel/breaks (Unlicense)

- Sources: https://github.com/switchangel/pad (commit `4f1b7bbddc72556a4246cc24e5ef282812f44d80`) and
  https://github.com/switchangel/breaks (commit `13784b105c6f55eb20653a510f70e6df1f1b6e32`)
- Licence file `LICENSE` in each: "This is free and unencumbered software released into the public domain."
- Credit (courtesy): Switch Angel.

### piano (CC BY 3.0)

- Source: Salamander Grand Piano V3 by Alexander Holm, https://archive.org/details/SalamanderGrandPianoV3, as
  packaged (mp3) in https://github.com/felixroos/dough-samples, commit `9eacfc86ec4393e68a463ff52b01c19cfaa77f38`.
- Statement (dough-samples README): "License: CC-by <http://creativecommons.org/licenses/by/3.0/> Author: Alexander
  Holm". Strudel's own prebake file carries the same note.
- **Credit required.** Credit line for About: "Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0
  (https://archive.org/details/SalamanderGrandPianoV3)".
- The dough-samples repository itself has no licence file; the licence above is the one stated for this pack.

### Sonic Pi samples (CC0)

- Source: https://github.com/sonic-pi-net/sonic-pi, folder `etc/samples`, commit
  `e8d303f36b5c373f71ce8d78c16aa104c2dcd437`.
- Statement (`etc/samples/README.md`): "The samples prefixed with `arovane_` have been kindly donated by Uwe Zahn
  (Arovane) under a Creative Commons 0 license. ... All other samples in this directory are from
  http://freesound.org and have also been placed in the public domain via the Creative Commons 0 License:
  http://creativecommons.org/publicdomain/zero/1.0/". The README lists the freesound page of each sample.
- No credit required. The Sonic Pi repository as a whole has no single SPDX licence (GitHub reports NOASSERTION),
  so this rests on the README statement for this folder, which is explicit and per-sample.
- Credit (courtesy): freesound authors, via the upstream README.

### Meadowlark factory library, kickmess kicks (CC0)

- Source: https://github.com/BillyDM/meadowlark-factory-library, commit `9e99c929508cd6c59bffd8cd953525b712bf9af1`.
- Statement (README): "All samples and presets found in this repo are licensed under the Creative Commons Zero (CC0)
  license." Licence file `LICENSE` is CC0 1.0 Universal.
- No credit required.

### VCSL, Versilian Community Sample Library (CC0), 0.2

- Source: https://github.com/sgossner/VCSL, commit `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`.
- Licence: CC0 1.0 (GitHub licence field `CC0-1.0`, file `LICENSE`). Strudel's prebake file notes "LICENSE: CC0
  general-purpose".
- The file list comes from the sample map in felixroos/dough-samples (`vcsl.json`); only a subset is mirrored.
- No credit required.

### garden by mot4i (informal licence, credit required), 0.2

- Source: https://github.com/mot4i/garden, commit `e1e1ad2bdb2b09106d3bdd8e076f862c39e9ef13`.
- Statement (README): "You are free to use, share, and adapt the samples, as long as you credit the source."
  There is no `LICENSE` file and GitHub reports no licence, so this is the author's plain-language grant.
- **Credit required:** "garden by mot4i, https://github.com/mot4i/garden". The uzu-drumkit credits mot4i for part
  of its kit as well.

### mridangam (CC BY-SA), 0.2, optional

- Source: https://github.com/yaxu/mrid, commit `5ba409cabb2893e6e8a52a15a2812c35585cdadb`.
- Statement (README): "Samples (c) Arthur Carabott 2022. Performer: Harishankar V Menon. Shared under a creative
  commons attribution share-alike license." dough-samples gives the version as 4.0:
  https://creativecommons.org/licenses/by-sa/4.0/
- **Credit and share-alike.** Credit line: "Mridangam samples (c) Arthur Carabott 2022, performer Harishankar V Menon,
  CC BY-SA 4.0". Used inside a track it is fine; redistributing the samples themselves must keep the same licence.

## No licence stated (private use only)

### tidal-drum-machines (TR-909 and TR-808 in 0.1, everything in 0.2)

- Source: https://github.com/geikha/tidal-drum-machines (continues https://github.com/ritchse/tidal-drum-machines),
  commit `6577395a4d05031728ced2ec3e5637fa89d8be48`.
- No `LICENSE` file, no GitHub licence field on either repository. README: "A huge collection of Drum Machines for
  SuperDirt and Tidal". The sounds are recordings of commercial machines (Roland, Linn, Akai, Boss ...).
- Strudel's website serves this pack to everyone, which is evidence of tolerance, not a licence.

### Dirt-Samples (0.2)

- Source: https://github.com/tidalcycles/Dirt-Samples, commit `c74fc80f8db8038f6a33648ffef5ac00a07ad402`.
- No `LICENSE` file, no GitHub licence field. README: "Set of samples used in SuperDirt and the TidalCycles
  tutorials ... There are duplicates among the files." Origins are mixed and undocumented.
- Strudel's website serves a subset of this pack to everyone.

### uzu-wavetables (0.2)

- Source: https://github.com/tidalcycles/uzu-wavetables, commit `3432ce3f35746356728f9bea3fea4b76624f98cd`.
- No `LICENSE` file. The README credits Adventure Kid's AKWF-FREE (CC0 on GitHub) for the `wt_vgame` waveforms and
  says nothing about the others.

## Looked at and not mirrored

| Pack | Why not |
| --- | --- |
| Dough-Samples (Bubobubobubobubo) | GPL-3.0 repository; a copyleft licence on sample data is not what Narsil wants. Optional later. |
| Clean-Samples (tidalcycles) | GPL-3.0, and it is a tool for building a clean sample set; it holds no samples. |
| clean-breaks (yaxu), crate (eddyflux) | No licence file in either repository (checked 2026-12-02). Do not mirror until the owners answer. |
| LMMS `data/samples` | LMMS is GPL-2.0 and the sample folders carry no provenance or per-sample licence. |
| Meta Open Sound (facebookincubator) | CC0 piano and guitars (and CC BY 4.0 sound effects). No drums; the piano is a CC0 alternative to Salamander if the credit line is ever a problem. |
| "Royalty-free" EDM and trance kick packs (MusicRadar SampleRadar, Markus Hakala's 500 kicks, MIDI Klowd trance kit, Hyperbits, Diode Eins and others) | Free to download and to use in music, but none of them states a licence that allows redistribution (search results and pages read 2026-12-02; the Hyperbits, Diode Eins and MIDI Klowd terms were not read in full). MusicRadar says "all we ask is that you don't re-distribute them". Hakala's 500 kicks (32 MB) were released through How To Make Electronic Music with the author's permission, with no formal licence text. A mirror is redistribution. |

## The public build

The public build (`npm run build:public`, `VITE_NARSIL_PUBLIC=1`) loads only the packs marked `"public": true` in
`samples/manifest.json`: uzu-drumkit (Unlicense), switchangel/pad and switchangel/breaks (Unlicense), the piano
(CC BY 3.0, credited in About), the Sonic Pi samples (CC0) and the Meadowlark kickmess kicks (CC0). Its About dialog
lists only those packs. The other packs stay in the private build.

To make another pack public: get a licence that allows redistribution (a licence file, or an answer from the
maintainers recorded here), then set `"public": true` for it. VCSL (CC0) is clear and could be flipped; it is not
loaded by the app yet.

Strudel itself is AGPL-3.0-or-later, and so is Narsil's own code (see `LICENSE`).
