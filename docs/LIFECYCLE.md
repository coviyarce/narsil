# Component lifecycle table

Every component and piece carries its stage here (PLAN.md, "The lifecycle of a new component or piece"). No component
skips a stage.

The stages:

1. **Narsil.** Built in this repository.
2. **Validate.** Used in a release, passes the review gate and synthetic-user tests, and the owner checks it by ear and eye.
3. **Synth research.** A written comparison with real synths and DAWs, and a recommendation. The owner picks.
4. **Varda.** The chosen version is brought to Varda.
5. **Covi-pi-1.** Visual components join the design system.

Sound pieces have no stage 5. Their last stage is Varda.

| Name | Stage | Date | Research note |
| --- | --- | --- | --- |
| Filter | 3, researched, awaiting owner pick | 2026-12-02 | [filter-ampenv.md](research/filter-ampenv.md) |
| Amp envelope | 3, researched, awaiting owner pick | 2026-12-02 | [filter-ampenv.md](research/filter-ampenv.md) |
| Drive | 3, researched, awaiting owner pick | 2026-12-02 | [drive-echo.md](research/drive-echo.md) |
| Echo | 3, researched, awaiting owner pick | 2026-12-02 | [drive-echo.md](research/drive-echo.md) |
| Space | 3, researched, awaiting owner pick | 2026-12-02 | [space-mixer.md](research/space-mixer.md) |
| Mixer | 3, researched, awaiting owner pick | 2026-12-02 | [space-mixer.md](research/space-mixer.md) |
| NsTree | 2, validated, pending synthetic-user tests | 2026-12-02 | none yet |
| NsScope | 2, validated, pending synthetic-user tests | 2026-12-02 | none yet |
| NsStrip | 2, validated, pending synthetic-user tests | 2026-12-02 | none yet |
| NsCodeReadout | 2, validated, pending synthetic-user tests | 2026-12-02 | none yet |
| Knob curve (`NsPropNumber`) | 2, validated, pending synthetic-user tests | 2026-12-02 | none yet |

Notes:

- The date is the day the row was written. It is not yet the day each stage was passed.
- The `stage` field in a piece file (`src/core/manifest/pieces/*.js`) is the position in a chain (PLAN.md 3.4). It is not
  this lifecycle stage. The lifecycle stage is the `lifecycle` field there, which still says `narsil` for all six modules.
  Updating it is for the pick that follows this note.
- When the owner picks, the piece file is revised in Narsil, and the row moves to stage 4.
