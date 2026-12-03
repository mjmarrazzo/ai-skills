#!/usr/bin/env node
// Validate a dossier JSON file and render it to one self-contained HTML file.
//
//   node dossier.mjs validate <dossier.json>
//   node dossier.mjs build    <dossier.json> [--out <file.html>] [--open]
//
// No dependencies. Exit 0 when clean, 1 with one line per violation, 2 on usage errors.

import { readFileSync, writeFileSync, existsSync, statSync, mkdtempSync } from 'node:fs';
import { dirname, resolve, join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = JSON.parse(readFileSync(join(HERE, 'dossier.schema.json'), 'utf8'));

// ---- structural: the subset of JSON Schema that dossier.schema.json uses ----

const typeOf = (v) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;

function deref(s) {
  while (s.$ref) {
    s = s.$ref.replace(/^#\//, '').split('/').reduce((node, key) => node[key], SCHEMA);
  }
  return s;
}

function check(schema, v, path, errs) {
  schema = deref(schema);

  if (schema.oneOf) {
    const variants = schema.oneOf.map(deref);
    const tags = variants.map((s) => s.properties?.type?.const);
    const i = tags.indexOf(v?.type);
    if (i < 0) {
      errs.push(`${path}.type: ${JSON.stringify(v?.type)} is not allowed here; use one of: ${tags.join(', ')}`);
      return;
    }
    return check(variants[i], v, path, errs);
  }

  if ('const' in schema) {
    if (v !== schema.const) errs.push(`${path}: must be ${JSON.stringify(schema.const)}`);
    return;
  }
  if (schema.enum) {
    if (!schema.enum.includes(v)) {
      errs.push(`${path}: ${JSON.stringify(v)} is not one of: ${schema.enum.join(', ')}`);
    }
    return;
  }

  const t = typeOf(v);
  if (schema.type && t !== schema.type && !(schema.type === 'number' && t === 'integer')) {
    errs.push(`${path}: expected ${schema.type}, found ${t}`);
    return;
  }

  if (t === 'string') {
    if (schema.minLength && v.trim().length < schema.minLength) errs.push(`${path}: must not be empty`);
    if (schema.pattern && !new RegExp(schema.pattern).test(v)) {
      errs.push(`${path}: ${JSON.stringify(v)} does not match ${schema.pattern}`);
    }
  } else if (t === 'array') {
    if (schema.minItems && v.length < schema.minItems) {
      errs.push(`${path}: needs at least ${schema.minItems} item(s)`);
    }
    if (schema.items) v.forEach((item, i) => check(schema.items, item, `${path}[${i}]`, errs));
  } else if (t === 'object') {
    const props = schema.properties || {};
    for (const key of schema.required || []) {
      if (!(key in v)) errs.push(`${path}.${key}: required`);
    }
    for (const [key, value] of Object.entries(v)) {
      if (props[key]) check(props[key], value, `${path}.${key}`, errs);
      else if (schema.additionalProperties === false) {
        errs.push(`${path}.${key}: unknown field (allowed: ${Object.keys(props).join(', ')})`);
      }
    }
  }
}

// ---- referential: what a schema cannot express ----

const PLACEHOLDER = /\b(TBD|TODO|FIXME)\b|fill in later|to be decided/i;
const VERSIONED = ['foundation', 'spec', 'plan'];

function semantic(d, dir, errs) {
  const latest = (name) => d[name]?.revisions.at(-1);
  const blockIds = (rev) => new Set((rev?.blocks || []).map((b) => b.id));

  for (const name of VERSIONED) {
    (d[name]?.revisions || []).forEach((rev, i) => {
      const at = `${name}.revisions[${i}]`;
      if (rev.v !== i + 1) errs.push(`${at}.v: expected ${i + 1}; revisions are numbered from 1 in order`);
      if (i > 0 && !rev.reason) errs.push(`${at}.reason: required on every revision after v1`);
      const seen = new Set();
      rev.blocks.forEach((b, j) => {
        if (seen.has(b.id)) errs.push(`${at}.blocks[${j}].id: "${b.id}" is used twice in this revision`);
        seen.add(b.id);
      });
    });
  }

  // One id means one thing across the whole document, so a reference never needs a section prefix.
  const owner = new Map();
  const claim = (id, where) => {
    if (owner.has(id)) errs.push(`${where}: id "${id}" is already used by ${owner.get(id)}`);
    else owner.set(id, where);
  };
  for (const name of VERSIONED) {
    (latest(name)?.blocks || []).forEach((b, j) => claim(b.id, `${name} block ${j}`));
  }
  d.decisions.forEach((x, i) => claim(x.id, `decisions[${i}]`));
  (d.execution?.deviations || []).forEach((x, i) => claim(x.id, `execution.deviations[${i}]`));
  (d.execution?.screens || []).forEach((x, i) => claim(x.id, `execution.screens[${i}]`));

  const everBlockIds = new Set();
  for (const name of VERSIONED) {
    for (const rev of d[name]?.revisions || []) rev.blocks.forEach((b) => everBlockIds.add(b.id));
  }
  const specNow = new Set([...blockIds(latest('spec')), ...blockIds(latest('foundation'))]);

  (d.spec?.revisions || []).forEach((rev, i) => {
    const ids = blockIds(rev);
    (rev.veto || []).forEach((item, j) => {
      if (!ids.has(item.ref)) {
        errs.push(`spec.revisions[${i}].veto[${j}].ref: "${item.ref}" is not a block in spec v${rev.v}`);
      }
    });
  });

  const plan = latest('plan');
  if (plan) {
    const at = `plan.revisions[${d.plan.revisions.length - 1}]`;
    const earlier = new Set();
    const covered = new Set();
    plan.blocks.forEach((task, j) => {
      const p = `${at}.blocks[${j}]`;
      task.implements.forEach((ref) => {
        if (!specNow.has(ref)) errs.push(`${p}.implements: "${ref}" is not a block in the current spec or foundation`);
        covered.add(ref);
      });
      (task.dependsOn || []).forEach((ref) => {
        if (!earlier.has(ref)) errs.push(`${p}.dependsOn: "${ref}" is not an earlier task`);
      });
      if (task.gate !== 'auto' && !task.gateReason) {
        errs.push(`${p}.gateReason: required when gate is "${task.gate}"; say why a human has to look`);
      }
      if (task.kind === 'migration' && task.gate === 'auto') {
        errs.push(`${p}.gate: a migration task cannot run unattended; use "live" or "review"`);
      }
      earlier.add(task.id);
    });
    for (const b of latest('spec')?.blocks || []) {
      if (b.type === 'change' && !covered.has(b.id)) {
        errs.push(`spec block "${b.id}": no plan task implements it; add it to a task's "implements"`);
      }
    }
  }

  const ARCH = ['locked', 'superseded'];
  const AUTO = ['pending', 'accepted', 'overridden'];
  d.decisions.forEach((x, i) => {
    const p = `decisions[${i}]`;
    const allowed = x.kind === 'auto' ? AUTO : ARCH;
    if (!allowed.includes(x.status)) {
      errs.push(`${p}.status: "${x.status}" is not valid for kind "${x.kind}"; use one of: ${allowed.join(', ')}`);
    }
    if (x.kind === 'auto' && !x.reversible) errs.push(`${p}.reversible: required on an auto decision`);
    if (x.status === 'superseded' && !x.supersededBy) errs.push(`${p}.supersededBy: required when status is "superseded"`);
    if (x.supersededBy && !d.decisions.some((y) => y.id === x.supersededBy)) {
      errs.push(`${p}.supersededBy: "${x.supersededBy}" is not a decision`);
    }
    (x.relates || []).forEach((ref) => {
      if (!everBlockIds.has(ref)) errs.push(`${p}.relates: "${ref}" is not a block in any revision`);
    });
  });

  const ex = d.execution;
  if (ex) {
    const frozen = d.plan?.revisions.find((rev) => rev.v === ex.planRev);
    if (!frozen) errs.push(`execution.planRev: plan v${ex.planRev} does not exist`);
    const taskIds = blockIds(frozen);
    const seen = new Set();
    ex.tasks.forEach((t, i) => {
      const p = `execution.tasks[${i}]`;
      if (frozen && !taskIds.has(t.id)) errs.push(`${p}.id: "${t.id}" is not a task in plan v${ex.planRev}`);
      if (seen.has(t.id)) errs.push(`${p}.id: "${t.id}" is listed twice`);
      seen.add(t.id);
      if (t.status === 'done' && !t.commit) errs.push(`${p}.commit: required when status is "done"`);
      if ((t.status === 'blocked' || t.status === 'skipped') && !t.note) {
        errs.push(`${p}.note: required when status is "${t.status}"; say why`);
      }
    });
    ex.deviations.forEach((x, i) => {
      const p = `execution.deviations[${i}]`;
      if (frozen && !taskIds.has(x.task)) errs.push(`${p}.task: "${x.task}" is not a task in plan v${ex.planRev}`);
      if (x.impact === 'follow-up' && !x.followUp) errs.push(`${p}.followUp: required when impact is "follow-up"`);
    });
    (ex.screens || []).forEach((s, i) => {
      const p = `execution.screens[${i}]`;
      if (s.block && !everBlockIds.has(s.block)) errs.push(`${p}.block: "${s.block}" is not a block in any revision`);
      for (const key of ['path', 'baseline']) {
        if (s[key] && !existsSync(resolve(dir, s[key]))) errs.push(`${p}.${key}: file not found: ${s[key]}`);
      }
    });
  }

  (function scan(v, path) {
    if (typeof v === 'string') {
      if (PLACEHOLDER.test(v)) errs.push(`${path}: placeholder text ("${v.match(PLACEHOLDER)[0]}"); decide it or drop it`);
    } else if (Array.isArray(v)) v.forEach((x, i) => scan(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scan(x, path ? `${path}.${k}` : k);
  })(d, '');
}

function validate(file) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { doc: null, errs: [`${file}: ${e.message}`] };
  }
  const errs = [];
  check(SCHEMA, doc, '$', errs);
  for (let i = 0; i < errs.length; i++) errs[i] = errs[i].replace(/^\$\.?/, '');
  // Referential checks assume the shape is right; running them on a malformed doc only adds noise.
  if (!errs.length) semantic(doc, dirname(resolve(file)), errs);
  return { doc, errs };
}

// ---- build ----

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};
const SHRINK_OVER_BYTES = 400 * 1024;
const MAX_EDGE_PX = 1800;

function dataUri(file) {
  const ext = extname(file).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`unsupported image type: ${file}`);
  let src = file;
  if (['.png', '.jpg', '.jpeg'].includes(ext) && statSync(file).size > SHRINK_OVER_BYTES) {
    try {
      const out = join(mkdtempSync(join(tmpdir(), 'dossier-')), basename(file));
      execFileSync('sips', ['-Z', String(MAX_EDGE_PX), file, '--out', out], { stdio: 'ignore' });
      src = out;
    } catch {
      // sips is macOS-only; elsewhere the image is embedded at full size.
    }
  }
  return `data:${mime};base64,${readFileSync(src).toString('base64')}`;
}

function build(file, out) {
  const { doc, errs } = validate(file);
  if (errs.length) return errs;
  const dir = dirname(resolve(file));
  for (const s of doc.execution?.screens || []) {
    s.src = dataUri(resolve(dir, s.path));
    if (s.baseline) s.baselineSrc = dataUri(resolve(dir, s.baseline));
  }
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const json = JSON.stringify(doc).replace(/</g, '\\u003c');
  const html = readFileSync(join(HERE, 'template.html'), 'utf8')
    .replace('__DOSSIER_TITLE__', () => esc(doc.meta.title))
    .replace('__DOSSIER_DATA__', () => json);
  writeFileSync(out, html);
  return [];
}

// ---- cli ----

const [cmd, file, ...rest] = process.argv.slice(2);
if (!['validate', 'build'].includes(cmd) || !file) {
  console.error('usage: dossier.mjs validate <dossier.json>\n       dossier.mjs build <dossier.json> [--out <file.html>] [--open]');
  process.exit(2);
}

if (cmd === 'validate') {
  const { errs } = validate(file);
  if (errs.length) {
    console.error(errs.join('\n'));
    console.error(`\n${errs.length} problem(s) in ${file}`);
    process.exit(1);
  }
  console.log(`ok: ${file}`);
} else {
  const outFlag = rest.indexOf('--out');
  const out = outFlag >= 0 ? rest[outFlag + 1] : file.replace(/\.json$/, '') + '.html';
  const errs = build(file, out);
  if (errs.length) {
    console.error(errs.join('\n'));
    console.error(`\n${errs.length} problem(s) in ${file}; nothing was built`);
    process.exit(1);
  }
  console.log(`built: ${resolve(out)} (${Math.round(statSync(out).size / 1024)} KB)`);
  if (rest.includes('--open')) {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
    spawn(opener, [resolve(out)], { detached: true, stdio: 'ignore', shell: process.platform === 'win32' }).unref();
  }
}
