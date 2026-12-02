// A very small Markdown-to-HTML renderer for the licence files shown in About. Everything is escaped first, so the
// output is safe for v-html. It knows headings, bullet and numbered lists, tables, paragraphs, **bold**, `code`,
// [text](url) and <url> links (http and https only).

const esc = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const safeUrl = (/** @type {string} */ u) => (/^https?:\/\//.test(u) ? u : '')

function inline(/** @type {string} */ raw) {
  let s = esc(raw)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${safeUrl(u)}" rel="noopener noreferrer">${t}</a>`)
  s = s.replace(/&lt;(https?:\/\/[^&\s]+)&gt;/g, (_, u) => `<a href="${safeUrl(u)}" rel="noopener noreferrer">${u}</a>`)
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s)<]+[^\s).,;:<])/g, (_, pre, u) => `${pre}<a href="${safeUrl(u)}" rel="noopener noreferrer">${u}</a>`)
  return s
}

const cells = (/** @type {string} */ line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())

/**
 * @param {string} md
 * @param {{ firstHeading?: number }} [opts] firstHeading: the HTML level for a Markdown "##" (default 4)
 */
export function renderMarkdown(md, { firstHeading = 4 } = {}) {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    if (h) {
      const level = Math.min(6, Math.max(2, firstHeading + h[1].length - 2))
      out.push(`<h${level}>${inline(h[2])}</h${level}>`)
      i++
      continue
    }
    if (/^\s*\|/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const head = cells(line)
      i += 2
      const rows = []
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]))
      out.push(
        `<table><thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead><tbody>` +
          rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table>'
      )
      continue
    }
    const list = /^(\s*)([-*]|\d+\.)\s+/.exec(line)
    if (list) {
      const tag = /\d/.test(list[2]) ? 'ol' : 'ul'
      const items = []
      while (i < lines.length && /^(\s*)([-*]|\d+\.)\s+/.test(lines[i])) {
        let item = lines[i++].replace(/^(\s*)([-*]|\d+\.)\s+/, '')
        while (i < lines.length && /^\s+\S/.test(lines[i]) && !/^(\s*)([-*]|\d+\.)\s+/.test(lines[i])) item += ' ' + lines[i++].trim()
        items.push(`<li>${inline(item)}</li>`)
      }
      out.push(`<${tag}>${items.join('')}</${tag}>`)
      continue
    }
    let para = line.trim()
    i++
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*\||\s*([-*]|\d+\.)\s)/.test(lines[i])) para += ' ' + lines[i++].trim()
    out.push(`<p>${inline(para)}</p>`)
  }
  return out.join('\n')
}

/** The credit lines a licence file asks for: the quoted text after "Credit line", "Credit line for About" or "Credit required". */
export function creditLines(/** @type {string} */ md) {
  const flat = md.replace(/\s+/g, ' ')
  const found = []
  for (const m of flat.matchAll(/Credit (?:line(?: for About)?|required)(?::\*\*|:)\s*"([^"]+)"/g)) found.push(m[1].trim())
  return [...new Set(found)]
}
