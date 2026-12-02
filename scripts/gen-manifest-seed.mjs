#!/usr/bin/env node
// Narsil manifest seed generator (PLAN 3.4, package P2).
//
// Reads the JSDoc blocks and the registerControl / register calls of the published Strudel npm packages
// and the Strudel website pages (.mdx) and writes src/core/manifest/seed.json: one entry per documented
// function, control or signal, with its documented name (@name), aliases, kind, params, ranges, a one-line
// summary, examples and the strudel.cc documentation URL.
//
// Usage:
//   node scripts/gen-manifest-seed.mjs <npmDir> <strudelRepoDir> [--out src/core/manifest/seed.json] [--verify]
//
//   --verify  also fetch every distinct documentation page from strudel.cc and check that the anchor id exists
//             (needs network); writes docsVerified: true | false on every entry that has a docs link
//
//   <npmDir>         folder holding unpacked tarballs: <npmDir>/<anything>/package/package.json
//   <strudelRepoDir> a clone of the Strudel repository (only website/src/pages/**/*.mdx is read)
//
// No dependencies beyond Node. The script reads source text only; it never executes Strudel code and it does
// not copy implementation code (only names, parameter metadata, one-line summaries and the documented examples).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://strudel.cc';

// ---------------------------------------------------------------- args

const args = process.argv.slice(2);
let verify = false;
let outPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/core/manifest/seed.json');
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') outPath = path.resolve(args[++i]);
  else if (args[i] === '--verify') verify = true;
  else positional.push(args[i]);
}
if (positional.length < 2) {
  console.error('usage: gen-manifest-seed.mjs <npmDir> <strudelRepoDir> [--out file] [--verify]');
  process.exit(2);
}
const [npmDir, repoDir] = positional.map((p) => path.resolve(p));

// ---------------------------------------------------------------- source discovery

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'test', 'bench', 'examples'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.mjs$/.test(e.name)) out.push(p);
  }
  return out;
}

const packages = [];
for (const d of fs.readdirSync(npmDir).sort()) {
  const root = path.join(npmDir, d, 'package');
  const pj = path.join(root, 'package.json');
  if (!fs.existsSync(pj)) continue;
  const { name, version } = JSON.parse(fs.readFileSync(pj, 'utf8'));
  packages.push({ name, version, root, files: walk(root).sort() });
}
if (!packages.length) throw new Error(`no unpacked packages found under ${npmDir}`);

// ---------------------------------------------------------------- JSDoc parsing

/** Split a JSDoc comment body into { description, tags: [{tag, value}] }. */
function parseComment(body) {
  const lines = body
    .split('\n')
    .map((l) => l.replace(/^\s*\*? ?/, '').replace(/\s+$/, ''));
  const desc = [];
  const tags = [];
  let cur = null;
  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line.trim())) inFence = !inFence;
    const m = !inFence && line.match(/^\s*@(\w+)\s*(.*)$/);
    if (m) {
      cur = { tag: m[1], value: m[2] };
      tags.push(cur);
    } else if (cur) cur.value += '\n' + line;
    else desc.push(line);
  }
  for (const t of tags) t.value = t.value.replace(/\s+$/, '');
  return { description: desc.join('\n').trim(), tags };
}

/** `{number | Pattern} name desc` -> param object. */
function parseParam(value) {
  const m = value.match(/^\{([^}]*)\}\s*(\[[^\]]*\]|\S+)?\s*-?\s*([\s\S]*)$/);
  if (!m) return { name: value.split(/\s/)[0], types: [], description: value.trim() };
  let [, typeStr, rawName = '', desc] = m;
  let optional = false;
  let dflt;
  let name = rawName;
  const om = rawName.match(/^\[(.*)\]$/);
  if (om) {
    optional = true;
    const [n, ...d] = om[1].split('=');
    name = n;
    if (d.length) dflt = d.join('=');
  }
  const types = typeStr
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean);
  const p = { name, types, description: oneLine(desc) };
  if (optional) p.optional = true;
  if (dflt !== undefined) p.default = coerce(dflt);
  return p;
}

function coerce(s) {
  s = String(s).trim().replace(/[.,;]$/, '');
  if (/^-?\d+(\.\d+)?$/.test(s) || /^-?\.\d+$/.test(s)) return Number(s);
  if (s === 'true') return true;
  if (s === 'false') return false;
  return s.replace(/^['"`]|['"`]$/g, '');
}

const oneLine = (s) => s.replace(/\s+/g, ' ').trim();

function stripMarkup(s) {
  return s
    .replace(/\{@link\s+([^}|\s]+)(?:[|\s]+([^}]*))?\}/g, (_, a, b) => b || a)
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '');
}

/** First sentence of the description, on one line, at most 220 chars. */
function summarise(desc) {
  const text = oneLine(stripMarkup(desc.split(/\n\s*\n/)[0] || ''));
  const m = text.match(/^(.*?[.!?])(\s|$)/);
  let s = m ? m[1] : text;
  if (s.length > 220) s = s.slice(0, 217).replace(/\s+\S*$/, '') + '...';
  return s;
}

const NUM = String.raw`-?\d*\.?\d+(?:e\d+)?`;

/** Find a numeric range in free text. */
function findRange(text) {
  const t = stripMarkup(text);
  let m =
    t.match(new RegExp(String.raw`(?:between|from)\s+(${NUM})\s*(?:and|to|-)\s*(${NUM})`, 'i')) ||
    t.match(new RegExp(String.raw`\(\s*(${NUM})\s*(?:-|to|\.\.)\s*(${NUM})\s*\)`, 'i')) ||
    t.match(new RegExp(String.raw`range(?:\s+of)?\s*:?\s*(${NUM})\s*(?:-|to|\.\.)\s*(${NUM})`, 'i'));
  if (m) {
    const min = Number(m[1]);
    const max = Number(m[2]);
    if (!Number.isNaN(min) && !Number.isNaN(max) && min < max) return { min, max };
  }
  return null;
}

function findDefault(text) {
  const t = stripMarkup(text);
  const m = t.match(new RegExp(String.raw`default(?:s)?(?:\s+(?:to|is|value|of))?\s*[:=]?\s*(${NUM}|\w+)`, 'i'));
  return m ? coerce(m[1]) : undefined;
}

function findUnit(text) {
  const t = stripMarkup(text);
  if (/\bHz\b|\bhertz\b/i.test(t)) return 'Hz';
  if (/\bmilliseconds?\b|\bms\b/i.test(t)) return 'ms';
  if (/\bseconds?\b|\bin sec\b/i.test(t)) return 's';
  return undefined;
}

// ---------------------------------------------------------------- following-statement analysis

/** Read a balanced (...) group starting at src[i] === '('. Returns { text, end }. */
function readBalanced(src, i) {
  let depth = 0;
  let str = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (str) {
      if (c === '\\') j++;
      else if (c === str) str = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') str = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return { text: src.slice(i + 1, j), end: j };
  }
  return { text: src.slice(i + 1), end: src.length };
}

/** String literals at argument depth 0..1 of a call: first arg (string | [strings]) and trailing string args. */
function parseRegisterArgs(argText) {
  // split top-level commas
  const parts = [];
  let depth = 0;
  let str = null;
  let last = 0;
  for (let j = 0; j < argText.length; j++) {
    const c = argText[j];
    if (str) {
      if (c === '\\') j++;
      else if (c === str) str = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') str = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) {
      parts.push(argText.slice(last, j));
      last = j + 1;
    }
  }
  parts.push(argText.slice(last));
  const lits = (s) => [...s.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
  return { parts: parts.map((p) => p.trim()), lits };
}

function findControlStatement(src, name) {
  const re = /export\s+const\s+(?:\{[^}]*\}|[\w$]+)\s*=\s*registerControl\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const st = analyseStatement(src, m.index);
    if (st.regNames[0] === name || st.exports.includes(name) || st.aliasArgs.includes(name)) return st;
  }
  return null;
}

// functions defined inside repl() are injected into the evaluation scope: documented in comments only
const PRIVATE_FILES = /core@[^/]*\/repl\.mjs$/;

const isControlVia = (v) => v === 'registerControl' || v === 'registerMultiControl';

const STMT = /^\s*(?:\/\/[^\n]*\n\s*)*export\s+(?:default\s+)?(?:async\s+)?(const|let|var|function\*?)\s*(\{[^}]*\}|[\w$]+)?/;

/**
 * Look at the code after a JSDoc block and describe it:
 * { exports: [names], via: 'registerControl'|'registerMultiControl'|'register'|'signal'|'function'|'value'|'prototype'|null,
 *   regNames: [...], aliasArgs: [...], multi?: n, isFn: boolean }
 */
function analyseStatement(src, from) {
  const rest = src.slice(from, from + 4000);
  const out = { exports: [], via: null, regNames: [], aliasArgs: [], isFn: false, at: -1 };
  const ex = rest.search(/export\s|Pattern\.prototype\./);
  if (ex >= 0) out.at = from + ex;
  const pm = rest.match(/^\s*(?:\/\/[^\n]*\n\s*)*Pattern\.prototype\.([\w$]+)\s*=/);
  if (pm) {
    out.via = 'prototype';
    out.exports = [pm[1]];
    out.regNames = [pm[1]];
    return out;
  }
  const m = rest.match(STMT);
  if (!m) return out;
  const [whole, kind, binding] = m;
  if (kind.startsWith('function')) {
    out.via = 'function';
    out.isFn = true;
    out.exports = binding ? [binding] : [];
    return out;
  }
  if (!binding) return out;
  out.exports = binding.startsWith('{')
    ? binding
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().split(/\s*:\s*/).pop())
        .filter(Boolean)
    : [binding];
  const after = rest.slice(whole.length).replace(/^\s*=\s*/, '');
  const cm = after.match(/^(registerControl|registerMultiControl|register)\s*\(/);
  if (cm) {
    out.via = cm[1];
    const { text } = readBalanced(after, after.indexOf('('));
    const { parts, lits } = parseRegisterArgs(text);
    out.regNames = lits(parts[0] || '');
    if (cm[1] === 'registerControl') out.aliasArgs = parts.slice(1).flatMap((p) => lits(p));
    if (cm[1] === 'registerMultiControl') {
      out.multi = Number(parts[1]);
      out.aliasArgs = parts.slice(2).flatMap((p) => lits(p));
    }
    return out;
  }
  out.isFn = /^(async\s*)?(\([^)]*\)|[\w$]+)\s*=>|^(async\s+)?function/.test(after);
  out.via = out.isFn ? 'function' : after.startsWith('signal(') ? 'signal' : 'value';
  return out;
}

// ---------------------------------------------------------------- scan packages

/** @type {Map<string, object>} id -> entry */
const entries = new Map();
const warnings = [];
const duplicates = [];

const controlRegistry = new Map(); // registered control name -> { aliases:Set, file, documentedAs? }

function expandMulti(names, n, aliases) {
  const regs = [];
  for (let i = 1; i <= n; i++) {
    let theseAliases = [...aliases];
    let theseNames = [...names];
    if (i === 1) {
      theseAliases = theseAliases.concat(theseAliases.map((a) => a + '1')).concat(names.map((x) => x + '1'));
    } else {
      theseAliases = theseAliases.map((a) => a + i);
      theseNames = theseNames.map((x) => x + i);
    }
    regs.push({ names: theseNames, aliases: theseAliases });
  }
  return regs;
}

for (const pkg of packages) {
  for (const file of pkg.files) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = `${pkg.name}@${pkg.version}/${path.relative(pkg.root, file)}`;
    const claimed = new Set();

    // 1. documented blocks
    const blockRe = /\/\*\*([\s\S]*?)\*\//g;
    let bm;
    while ((bm = blockRe.exec(src))) {
      const { description, tags } = parseComment(bm[1]);
      if (!tags.length && !description) continue;
      const line = src.slice(0, bm.index).split('\n').length;
      let stmt = analyseStatement(src, bm.index + bm[0].length);
      const t = (n) => tags.filter((x) => x.tag === n).map((x) => x.value);
      const nameTag = t('name')[0] || t('function')[0] || t('method')[0];
      if (!stmt.via && nameTag) {
        // comments sit between the block and its registerControl (hpf): look the control up by name
        const other = findControlStatement(src, nameTag.trim());
        if (other) stmt = other;
      }
      let privateName = null;
      if (!nameTag && !stmt.exports.length && PRIVATE_FILES.test(rel) && description) {
        const pm = src.slice(bm.index + bm[0].length, bm.index + bm[0].length + 400).match(/^\s*(?:let [^\n]*\n\s*)*(?:const|function)\s+([\w$]+)/);
        if (pm) privateName = pm[1];
      }
      let name = nameTag ? nameTag.trim() : stmt.exports[0] || stmt.regNames[0] || privateName;
      if (!name) continue;
      // a block with no @name documenting a multi-name destructure belongs to the first export
      if (name.startsWith('_') && !nameTag) continue;
      let memberof = (t('memberof')[0] || '').trim();
      if (!memberof && stmt.via === 'prototype' && !nameTag) memberof = 'Pattern';
      const synonyms = [...new Set([...t('synonyms'), ...t('alias')].flatMap((s) => s.split(/[ ,\n]+/)).filter(Boolean))];
      // Published 1.2.6 has a few JSDoc blocks sitting above the wrong registerControl (delaytime's block is
      // named delayspeed). When the @name is not one of the statement's names but all of its synonyms are,
      // the block belongs to the statement's first name.
      const stNames = new Set([...stmt.exports, ...stmt.regNames, ...stmt.aliasArgs]);
      if (nameTag && stNames.size && isControlVia(stmt.via) && !stNames.has(name)) {
        if (synonyms.length && synonyms.every((x) => stNames.has(x))) {
          warnings.push(`block "${name}" at ${rel}:${line} sits above ${[...stNames][0]}; renamed to ${stmt.exports[0] || [...stNames][0]}`);
          name = stmt.exports[0] || [...stNames][0];
        } else {
          // the block documents a control registered elsewhere in the same file (label sits above activeLabel)
          const other = findControlStatement(src, name);
          warnings.push(
            `block "${name}" at ${rel}:${line} does not match the registerControl below it (${[...stNames][0]}); ` +
              (other ? 'attached to its own registerControl' : 'ignored'),
          );
          if (!other) continue;
          stmt = other;
        }
      }
      const longname = memberof ? `${memberof}#${name}` : name;
      const params = t('param').map(parseParam);
      const examples = t('example').map((e) => e.replace(/^\s*\n/, '').replace(/\s+$/, '')).filter(Boolean);
      const tagList = [...new Set(t('tags').flatMap((s) => s.split(/[ ,\n]+/)).filter(Boolean))];
      const returns = (t('returns')[0] || t('return')[0] || '').match(/^\{([^}]*)\}/)?.[1] ?? (t('returns')[0] || t('return')[0] ? 'Pattern' : undefined);

      const e = {
        name,
        longname,
        _stmt: stmt,
        _file: rel,
        _line: line,
        _synonyms: synonyms,
        description: description,
        params,
        examples,
        tags: tagList,
        memberof: memberof || undefined,
        returns,
        _private: !!privateName,
      };
      if (entries.has(longname)) {
        duplicates.push({ longname, kept: entries.get(longname)._file + ':' + entries.get(longname)._line, dropped: rel + ':' + line });
        continue; // first wins (jsdoc.json reduce would let the last win; order in the repo is file order, listed in docs)
      }
      if (stmt.at >= 0) claimed.add(stmt.at);
      entries.set(longname, e);
    }

    // 2. control registrations with no JSDoc block: keep them as undocumented controls
    const regRe = /export\s+const\s+(\{[^}]*\}|[\w$]+)\s*=\s*(registerControl|registerMultiControl)\s*\(/g;
    let rm;
    while ((rm = regRe.exec(src))) {
      const stmtStart = rm.index;
      if (claimed.has(stmtStart)) continue;
      const stmt = analyseStatement(src, stmtStart);
      const line = src.slice(0, stmtStart).split('\n').length;
      const key = '@undocumented:' + stmt.regNames[0] + (stmt.multi ? '*' : '');
      if (stmt.via === 'registerMultiControl') {
        for (const r of expandMulti(stmt.regNames, stmt.multi, stmt.aliasArgs)) {
          const nm = r.names[0];
          if (!entries.has('@u:' + nm)) {
            entries.set('@u:' + nm, undocumentedControl(nm, r.aliases, stmt, rel, line));
          }
        }
      } else if (stmt.regNames[0] && !entries.has('@u:' + stmt.regNames[0])) {
        entries.set('@u:' + stmt.regNames[0], undocumentedControl(stmt.regNames[0], stmt.aliasArgs, stmt, rel, line));
      }
    }
  }
}

function undocumentedControl(name, aliases, stmt, file, line) {
  return {
    name,
    longname: name,
    _stmt: { ...stmt, regNames: [name, ...stmt.regNames.slice(1)], aliasArgs: aliases },
    _file: file,
    _line: line,
    _synonyms: [],
    description: '',
    params: [],
    examples: [],
    tags: [],
    returns: undefined,
    undocumented: true,
  };
}

// ---------------------------------------------------------------- the website: where each function is rendered

function walkMdx(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkMdx(p, out);
    else if (/\.mdx$/.test(e.name)) out.push(p);
  }
  return out;
}

/** github-slugger (what rehype-slug uses), without the dependency. */
function makeSlugger() {
  const seen = new Map();
  return (text) => {
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replace(/ /g, '-');
    let slug = base;
    let n = seen.get(base);
    if (n === undefined) seen.set(base, 0);
    else {
      slug = `${base}-${++n}`;
      seen.set(base, n);
    }
    return slug;
  };
}

const pagesDir = path.join(repoDir, 'website/src/pages');
/** longname -> [{ page, slug, heading, depth, h, file, line }] */
const mdxIndex = new Map();
const mdxNames = new Set();
for (const file of walkMdx(pagesDir).sort()) {
  const route = '/' + path.relative(pagesDir, file).replace(/\.mdx$/, '').replace(/\/index$/, '') + '/';
  const slug = makeSlugger();
  let heading = null;
  let inFence = false;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((l, i) => {
    if (/^\s*```/.test(l)) inFence = !inFence;
    if (inFence) return;
    const hm = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (hm) {
      const text = hm[2].replace(/`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*]/g, '').trim();
      heading = { text, slug: slug(text), depth: hm[1].length };
      return;
    }
    for (const jm of l.matchAll(/<JsDoc\b([^>]*?)\/?>/g)) {
      const nm = jm[1].match(/\bname=["']([^"']+)["']/);
      if (!nm) continue;
      const hh = jm[1].match(/\bh=\{(\d+)\}/);
      const rec = {
        page: route,
        slug: heading?.slug ?? null,
        heading: heading?.text ?? null,
        h: hh ? Number(hh[1]) : 3,
        file: path.relative(repoDir, file),
        line: i + 1,
      };
      mdxNames.add(nm[1]);
      if (!mdxIndex.has(nm[1])) mdxIndex.set(nm[1], []);
      mdxIndex.get(nm[1]).push(rec);
    }
  });
}

/** Pick the best page/anchor record for a function. */
function pickDocs(e) {
  const recs = mdxIndex.get(e.longname) || mdxIndex.get(e.name) || [];
  if (!recs.length) return null;
  const score = (r) =>
    (r.page.startsWith('/learn/') ? 4 : 0) +
    (r.heading && r.heading.toLowerCase() === e.name.toLowerCase() ? 2 : 0) +
    (r.heading && r.heading.toLowerCase() === e.longname.toLowerCase() ? 2 : 0);
  return [...recs].sort((a, b) => score(b) - score(a))[0];
}

// jsdoc-doc rule used by website/src/pages/reference.astro (isValid in jsDocsUtils.mjs)
const onReference = (e) =>
  !!e.name && !e.name.startsWith('_') && !!e.description && !(e.tags.includes('superdirt') && !e.tags.includes('superdough'));

// ---------------------------------------------------------------- build output

const ALL_ALIAS = new Map(); // alias -> [ids]
const out = [];

for (const e of entries.values()) {
  const st = e._stmt;
  const isControl = st.via === 'registerControl' || st.via === 'registerMultiControl';
  const isRegister = st.via === 'register';
  const isProto = st.via === 'prototype';

  // aliases: @synonyms + other export names of the same statement + registerControl alias args + first registered name
  const aliasSet = new Set(e._synonyms);
  for (const x of st.exports) aliasSet.add(x);
  for (const x of st.regNames.slice(0, isControl ? 1 : st.regNames.length)) aliasSet.add(x);
  for (const x of st.aliasArgs) aliasSet.add(x);
  if (st.via === 'registerMultiControl') {
    const first = expandMulti(st.regNames, st.multi, st.aliasArgs);
    first.forEach((r) => r.names.slice(0, 1).concat(r.aliases).forEach((x) => aliasSet.add(x)));
  }
  aliasSet.delete(e.name);
  // only keep identifier-like aliases that are not the documented name of some other entry in the same statement
  const aliases = [...aliasSet].filter((a) => /^[A-Za-z_$][\w$]*$/.test(a)).sort();

  // kind and usage
  let kind;
  let usage;
  const inSignal = /\/signal\.mjs$/.test(e._file);
  if (isControl) {
    kind = 'control';
    usage = { method: true, function: true };
  } else if (inSignal && !e.params.length && (st.via === 'signal' || st.via === 'value') && !st.isFn) {
    kind = 'signal';
    usage = { method: false, function: true };
  } else if (e.memberof === 'Pattern' || isRegister || isProto) {
    kind = 'method';
    usage = { method: true, function: isRegister };
  } else {
    kind = 'function';
    usage = { method: false, function: true };
  }

  // params with ranges
  const params = e.params.map((p) => {
    const q = { name: p.name, types: p.types };
    const types = p.types.map((x) => x.toLowerCase());
    q.patternable = types.includes('pattern');
    const base = p.types.find((x) => x.toLowerCase() !== 'pattern');
    if (base) q.valueType = base;
    if (p.optional) q.optional = true;
    if (p.default !== undefined) q.default = p.default;
    if (p.description) q.description = p.description;
    const text = `${p.name} ${p.description || ''}`;
    const r = findRange(p.description || '');
    if (r) Object.assign(q, { min: r.min, max: r.max, rangeSource: 'param' });
    if (q.default === undefined) {
      const d = findDefault(p.description || '');
      if (d !== undefined) q.default = d;
    }
    const u = findUnit(text);
    if (u) q.unit = u;
    return q;
  });
  // a control's range often lives in the main description
  if (kind === 'control' && params.length) {
    const p0 = params[0];
    if (p0.min === undefined) {
      const r = findRange(e.description);
      if (r) Object.assign(p0, { min: r.min, max: r.max, rangeSource: 'description' });
    }
    if (p0.default === undefined) {
      const d = findDefault(e.description);
      if (d !== undefined) p0.default = d;
    }
  }

  // docs
  let docs = null;
  let docsUrl = null;
  let docsSource = null;
  let docsDoubtful;
  if (!e.undocumented && !e._private) {
    const rec = pickDocs(e);
    if (rec && rec.slug) {
      docs = `${rec.page}#${rec.slug}`;
      docsUrl = SITE + docs;
      docsSource = 'learn-page';
      const exact = rec.heading && [e.name.toLowerCase(), e.longname.toLowerCase()].includes(rec.heading.toLowerCase());
      if (!exact || rec.h !== 0) {
        docsDoubtful = exact
          ? 'JsDoc is rendered with its own heading without an id; anchor is the section heading'
          : `anchor is the section "${rec.heading}", which is not named after the function`;
      }
    } else if (onReference(e)) {
      docs = `/reference/#${encodeURIComponent(e.longname)}`;
      docsUrl = SITE + docs;
      docsSource = 'reference-page';
    }
  }

  const entry = {
    name: e.name,
    longname: e.longname,
    kind,
    usage,
    documented: !e.undocumented,
    ...(e._private ? { scope: 'repl (injected into the evaluation scope; not rendered on strudel.cc)' } : {}),
    aliases,
    summary: summarise(e.description),
    params,
    examples: e.examples,
    ...(e.returns ? { returns: e.returns } : {}),
    ...(e.tags.length ? { tags: e.tags } : {}),
    ...(kind === 'control' && st.regNames.length > 1
      ? { controlParams: st.regNames, controlParamsNote: 'the colon form "a:b:c" in mini-notation fills these names in order' }
      : {}),
    docs,
    docsUrl,
    docsSource,
    ...(docsDoubtful ? { docsDoubtful } : {}),
    source: `${e._file}:${e._line}`,
  };
  out.push(entry);
  for (const a of aliases) {
    if (!ALL_ALIAS.has(a)) ALL_ALIAS.set(a, []);
    ALL_ALIAS.get(a).push(e.longname);
  }
}

// an alias that is itself the documented name of another entry is not an alias of this one
const documentedNames = new Set(out.filter((x) => x.documented).map((x) => x.name));
for (const x of out) x.aliases = x.aliases.filter((a) => !documentedNames.has(a) || a === x.name);

// undocumented controls already covered by a documented entry (as its name or alias) are not separate entries
{
  const covered = new Set();
  for (const x of out) if (x.documented) [x.name, ...x.aliases].forEach((n) => covered.add(n));
  for (let i = out.length - 1; i >= 0; i--) if (!out[i].documented && covered.has(out[i].name)) out.splice(i, 1);
}

out.sort((a, b) => a.longname.localeCompare(b.longname));

const seenIds = new Set();
for (const x of out) {
  const id = x.longname;
  if (seenIds.has(id)) warnings.push('duplicate id ' + id);
  seenIds.add(id);
}

if (verify) {
  const pages = new Map(); // route -> Set(ids) | null
  for (const x of out) if (x.docs) pages.set(x.docs.split('#')[0], null);
  for (const route of pages.keys()) {
    try {
      const res = await fetch(SITE + route);
      if (!res.ok) throw new Error(String(res.status));
      const html = await res.text();
      pages.set(route, new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1])));
    } catch (err) {
      warnings.push(`verify: could not fetch ${route}: ${err.message}`);
    }
  }
  for (const x of out) {
    if (!x.docs) continue;
    const ids = pages.get(x.docs.split('#')[0]);
    x.docsVerified = ids ? ids.has(decodeURIComponent(x.docs.split('#')[1])) : false;
  }
}

const byKind = {};
for (const x of out) byKind[x.kind] = (byKind[x.kind] || 0) + 1;
const documented = out.filter((x) => x.documented);
const mdxMissing = [...mdxNames].filter((n) => !entries.has(n) && !out.some((x) => x.name === n));

const seed = {
  schema: 1,
  generator: 'scripts/gen-manifest-seed.mjs',
  site: SITE,
  sources: packages.map((p) => `${p.name}@${p.version}`),
  docsPages: 'strudel repository head, website/src/pages/**/*.mdx',
  anchorScheme:
    'learn page: <route>#<github-slug of the nearest preceding heading to <JsDoc name="longname">>; fallback /reference/#<longname> (url-encoded)',
  counts: {
    total: out.length,
    documented: documented.length,
    undocumented: out.length - documented.length,
    byKind,
    withLearnAnchor: out.filter((x) => x.docsSource === 'learn-page').length,
    withReferenceAnchor: out.filter((x) => x.docsSource === 'reference-page').length,
    withoutDocs: out.filter((x) => !x.docs).length,
    doubtfulAnchors: out.filter((x) => x.docsDoubtful).length,
    ...(verify
      ? {
          anchorsVerifiedLive: out.filter((x) => x.docsVerified === true).length,
          anchorsNotFoundLive: out.filter((x) => x.docsVerified === false).length,
        }
      : {}),
  },
  entries: out,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(seed, null, 1) + '\n');

console.log(`wrote ${path.relative(process.cwd(), outPath)}`);
console.log(JSON.stringify(seed.counts, null, 1));
if (duplicates.length) console.log(`duplicate documented names dropped (first wins): ${duplicates.length}`);
if (duplicates.length) for (const d of duplicates) console.log('  ', d.longname, 'kept', d.kept, 'dropped', d.dropped);
console.log(`mdx names with no published JSDoc entry: ${mdxMissing.length}`);
if (mdxMissing.length) console.log('  ' + mdxMissing.join(', '));
for (const w of warnings) console.log('warning:', w);
