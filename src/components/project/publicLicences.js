// The licence record of the public build (About dialog): written from the `public: true` packs of
// samples/manifest.json, so it names only the sample packs the public build can load and never drifts from them.

/**
 * @param {{ packs: any[] }} manifest the parsed samples/manifest.json
 * @returns {string} Markdown in the shape of LICENCES.md (creditLines() reads the "Credit required" lines)
 */
export function publicLicenceMarkdown(manifest) {
  const out = ['# Sample licences', '', 'This build loads only the sample packs below. Each one has a clear licence that allows redistribution.', '']
  for (const p of manifest.packs.filter((/** @type {any} */ x) => x.public === true)) {
    out.push(`### ${p.title} (${p.licence.id})`, '')
    out.push(`- Source: https://github.com/${p.repo}, commit \`${p.commit}\`.`)
    out.push(`- Licence: ${p.licence.id}. ${p.licence.quote}`)
    if (/^CC-BY(-|$)/.test(p.licence.id)) out.push(`- **Credit required:** "${p.credit}"`)
    else out.push(`- Credit (courtesy): ${p.credit}`)
    out.push('')
  }
  return out.join('\n')
}
