#!/usr/bin/env node
// Create, edit, validate and render a dossier: one JSON file per piece of work,
// rendered to one self-contained HTML file. GUIDE.md is the writer's reference.
//
// No dependencies. Exit 0 when clean, 1 with one line per violation, 2 on usage errors.
// Every command that changes the file validates the result first and writes nothing if it fails.

import { readFileSync, readdirSync, writeFileSync, existsSync, statSync, mkdtempSync, mkdirSync, copyFileSync, renameSync } from 'node:fs';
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
// People read these fields; the caps keep the page skimmable. Keyed by field name wherever it appears.
const WORD_CAP = Object.fromEntries([
  ...['what', 'why', 'summary', 'hardestToChange', 'riskiestInvariant', 'ruledOut', 'gaps', 'approach', 'decision'].map((k) => [k, 60]),
  ...['details', 'body', 'intent', 'purpose'].map((k) => [k, 120]),
]);

function semantic(d, dir, errs) {
  const latest = (name) => d[name]?.revisions.at(-1);
  const blockIds = (rev) => new Set((rev?.blocks || []).map((b) => b.id));

  if (!d.brief && VERSIONED.some((name) => d[name])) {
    errs.push('brief: required before foundation, spec or plan is written');
  }
  const fnd = d.brief?.foundations;
  if (fnd && !fnd.kinds.length && !fnd.reason) {
    errs.push('brief.foundations.reason: required when kinds is empty; say why this work has no foundation');
  }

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

  (function scan(v, path, key) {
    if (typeof v === 'string') {
      if (PLACEHOLDER.test(v)) errs.push(`${path}: placeholder text ("${v.match(PLACEHOLDER)[0]}"); decide it or drop it`);
      const words = v.replace(/```[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length;
      if (WORD_CAP[key] && words > WORD_CAP[key]) errs.push(`${path}: ${words} words, cap is ${WORD_CAP[key]}; lead with the point and cut`);
    } else if (Array.isArray(v)) v.forEach((x, i) => scan(x, `${path}[${i}]`, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scan(x, path ? `${path}.${k}` : k, k);
  })(d, '');
}

function validateDoc(doc, dir) {
  const errs = [];
  check(SCHEMA, doc, '$', errs);
  for (let i = 0; i < errs.length; i++) errs[i] = errs[i].replace(/^\$\.?/, '');
  // Referential checks assume the shape is right; running them on a malformed doc only adds noise.
  if (!errs.length) semantic(doc, dir, errs);
  return errs;
}

function validate(file) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { doc: null, errs: [`${file}: ${e.message}`] };
  }
  return { doc, errs: validateDoc(doc, dirname(resolve(file))) };
}

// ---- edit ----

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// plan.latest.blocks[t3].gate  ->  ['plan', 'latest', 'blocks', ['t3'], 'gate']
function parsePath(path) {
  const out = [];
  for (const part of path.split('.')) {
    const m = /^([^[\]]*)((?:\[[^\]]+\])*)$/.exec(part);
    if (!m) throw new Error(`bad path segment "${part}"`);
    if (m[1]) out.push(m[1]);
    for (const sel of m[2].match(/\[[^\]]+\]/g) || []) out.push([sel.slice(1, -1)]);
  }
  return out;
}

// A selector is an array index (negative counts from the end) or the id of an item.
function step(node, seg, path, create) {
  if (Array.isArray(seg)) {
    if (!Array.isArray(node)) throw new Error(`${path}: [${seg[0]}] needs an array`);
    if (/^-?\d+$/.test(seg[0])) {
      const i = Number(seg[0]) < 0 ? node.length + Number(seg[0]) : Number(seg[0]);
      return { parent: node, key: i };
    }
    let i = node.findIndex((x) => x?.id === seg[0]);
    if (i < 0) {
      if (!create) throw new Error(`${path}: no item with id "${seg[0]}"`);
      i = node.push({ id: seg[0] }) - 1;
    }
    return { parent: node, key: i };
  }
  if (node === null || typeof node !== 'object' || Array.isArray(node)) throw new Error(`${path}: "${seg}" needs an object`);
  if (seg === 'latest' && Array.isArray(node.revisions)) return { parent: node.revisions, key: node.revisions.length - 1 };
  return { parent: node, key: seg };
}

function locate(doc, path, create = false) {
  const segs = parsePath(path);
  let ref = { parent: { root: doc }, key: 'root' };
  for (const seg of segs) {
    let node = ref.parent[ref.key];
    // An [id] under a list that does not exist yet (execution.screens, extras) starts the list.
    if (node === undefined && create && Array.isArray(seg) && !/^-?\d+$/.test(seg[0])) node = ref.parent[ref.key] = [];
    if (node === undefined) throw new Error(`${path}: nothing at "${Array.isArray(seg) ? `[${seg[0]}]` : seg}"`);
    ref = step(node, seg, path, create);
  }
  return ref;
}

function readValue(arg) {
  if (arg === undefined) throw new Error('missing value');
  const raw = arg === '-' ? readFileSync(0, 'utf8') : arg.startsWith('@') ? readFileSync(arg.slice(1), 'utf8') : arg;
  try {
    return JSON.parse(raw);
  } catch (e) {
    if (arg === '-' || arg.startsWith('@')) throw new Error(`value is not valid JSON: ${e.message}`);
    return raw;
  }
}

function load(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${file}: ${e.message}`);
  }
}

// Validate, then replace the file in one rename so a reader never sees half a document.
function save(file, doc) {
  doc.meta.updated = today();
  const errs = validateDoc(doc, dirname(resolve(file)));
  if (errs.length) return errs;
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(doc, null, 2) + '\n');
  renameSync(tmp, file);
  return [];
}

const EDITS = {
  set(doc, path, value) {
    const { parent, key } = locate(doc, path, true);
    const last = parsePath(path).at(-1);
    const byId = Array.isArray(last) && !/^-?\d+$/.test(last[0]);
    const plain = value !== null && typeof value === 'object' && !Array.isArray(value);
    // set 'screens[s-home]' {…} keeps the id the path names.
    parent[key] = byId && plain && value.id === undefined ? { id: last[0], ...value } : value;
  },
  merge(doc, path, value) {
    const { parent, key } = locate(doc, path, true);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('merge needs a JSON object');
    parent[key] = { ...(parent[key] || {}), ...value };
  },
  add(doc, path, value) {
    const { parent, key } = locate(doc, path, true);
    if (parent[key] === undefined) parent[key] = [];
    if (!Array.isArray(parent[key])) throw new Error(`${path}: not an array`);
    parent[key].push(value);
  },
  remove(doc, path) {
    const { parent, key } = locate(doc, path);
    if (Array.isArray(parent)) parent.splice(key, 1);
    else delete parent[key];
  },
};

function revise(doc, name, reason) {
  if (!VERSIONED.includes(name)) throw new Error(`"${name}" is not versioned; use one of: ${VERSIONED.join(', ')}`);
  const revs = doc[name]?.revisions;
  if (!revs?.length) throw new Error(`${name}: nothing to revise yet; write v1 with "set ${name}"`);
  if (name === 'plan' && doc.execution) throw new Error('plan: frozen once execution exists; record a deviation instead');
  if (!reason) throw new Error('--reason is required');
  doc.meta.status = 'planning';
  const next = structuredClone(revs.at(-1));
  delete next.review;
  revs.push({ ...next, v: revs.length + 1, date: today(), reason });
  return revs.length;
}

const FINISHED = ['done', 'skipped'];
const STOP_AFTER = ['review', 'eyes'];

function git(file, args) {
  try {
    return execFileSync('git', args, { cwd: dirname(resolve(file)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

// One runner per dossier: there is no lock. A task left in-progress by a crashed run is handed out again.
// state: ready (a task is claimed) | waiting (a person must act) | blocked | complete.
function nextTask(doc, file, opts) {
  const plan = doc.plan?.revisions.at(-1);
  if (!plan) throw new Error('plan: not written');
  if (!planApproved(doc, plan.v)) {
    return { state: 'waiting', reason: doc.meta.oversight === 'auto'
      ? `plan v${plan.v} is not approved. Unattended run: approve <file> plan v${plan.v} --by auto`
      : `plan v${plan.v} is not approved. A person approves, then: approve <file> plan v${plan.v}` };
  }
  if (doc.meta.status !== 'executing') {
    return { state: 'waiting', reason: doc.meta.status === 'needs-you'
      ? 'stopped for a person. After they say continue: resume <file>'
      : `meta.status is ${doc.meta.status}: a section changed after approval. A person approves the new revisions, then the plan again` };
  }
  if (!doc.execution) {
    const repo = opts.repo && typeof opts.repo === 'string' ? resolve(opts.repo) : undefined;
    const baseSha = git(repo ? join(repo, 'x') : file, ['rev-parse', 'HEAD']);
    doc.execution = { planRev: plan.v, started: today(), ...(repo && { repo }), ...(baseSha && { baseSha }), tasks: [], deviations: [], verification: [] };
  }
  const ex = doc.execution;
  const blocks = doc.plan.revisions.find((r) => r.v === ex.planRev).blocks;
  const state = (id) => ex.tasks.find((t) => t.id === id)?.status || 'pending';
  const counts = {
    done: blocks.filter((t) => FINISHED.includes(state(t.id))).length,
    total: blocks.length,
    blocked: blocks.filter((t) => state(t.id) === 'blocked').map((t) => t.id),
  };
  const resumed = blocks.find((t) => state(t.id) === 'in-progress');
  const pick = resumed
    || blocks.find((t) => state(t.id) === 'pending' && (t.dependsOn || []).every((d) => FINISHED.includes(state(d))));
  if (!pick) {
    if (counts.done === counts.total) return { state: 'complete', ...counts };
    return { state: 'blocked', reason: 'no task is ready: every remaining task is blocked or depends on one', ...counts };
  }
  if (pick.gate === 'live' && opts.go !== pick.id) {
    return { state: 'waiting', reason: `${pick.id} is a live task: a person approves it, then: next-task <file> --go ${pick.id}`, task: pick, ...counts };
  }
  const entry = ex.tasks.find((t) => t.id === pick.id);
  if (entry) entry.status = 'in-progress';
  else ex.tasks.push({ id: pick.id, status: 'in-progress' });
  const refs = [doc.foundation, doc.spec].flatMap((sec) => sec?.revisions.at(-1)?.blocks || []).filter((b) => pick.implements.includes(b.id));
  return {
    state: 'ready',
    ...(resumed && { resumed: true, hint: `a run stopped during this task: check git log for ${pick.id} before redoing it` }),
    task: pick,
    implements: refs,
    stopAfter: STOP_AFTER.includes(pick.gate) && doc.meta.oversight !== 'auto',
    ...counts,
  };
}

function finishTask(doc, file, id, opts) {
  const ex = doc.execution;
  const t = ex?.tasks.find((x) => x.id === id);
  if (t?.status !== 'in-progress') throw new Error(`${id}: not in progress; run next-task first`);
  const given = ['commit', 'blocked', 'skipped'].filter((k) => opts[k] !== undefined);
  if (given.length !== 1) throw new Error('give exactly one of --commit <sha>, --blocked "<why>", --skipped "<why>"');
  const [kind] = given;
  if (typeof opts[kind] !== 'string') throw new Error(`--${kind} needs a value`);
  const where = ex.repo ? join(ex.repo, 'x') : file;
  if (kind === 'commit' && git(where, ['cat-file', '-e', `${opts.commit}^{commit}`]) === null) {
    throw new Error(`${opts.commit}: not a commit in this repository`);
  }
  const status = kind === 'commit' ? 'done' : kind;
  t.status = status;
  if (kind === 'commit') t.commit = opts.commit;
  const note = kind === 'commit' ? opts.note : opts[kind];
  if (typeof note === 'string') t.note = note;
  const gate = doc.plan.revisions.find((r) => r.v === ex.planRev).blocks.find((b) => b.id === id).gate;
  const gateStop = status === 'done' && STOP_AFTER.includes(gate);
  if (gateStop && doc.meta.oversight === 'auto') {
    autoDecision(doc, `d-auto-gate-${id}`, 'execution', `Passed the ${gate} gate on ${id} without a person`, `${id} committed at ${opts.commit}; the run did not stop for ${gate}.`, 'costly');
  } else if (status === 'blocked' || gateStop) doc.meta.status = 'needs-you';
  return `${status}${doc.meta.status === 'needs-you' ? '; stopped for a person (meta.status needs-you)' : ''}`;
}

// Resolves the workspace the way every skill used to describe in prose.
// Inside a worktree, .claude-plans lives in the main checkout but the branch is the worktree's.
function plansRoot(dir) {
  const common = git(join(dir, 'x'), ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return join(common ? dirname(common) : dir, '.claude-plans');
}

// Accepts the dossier.json path, its workspace directory, or the workspace name under .claude-plans.
function dossierPath(arg) {
  if (existsSync(arg)) return statSync(arg).isDirectory() ? join(arg, 'dossier.json') : arg;
  const named = join(plansRoot(resolve('.')), arg, 'dossier.json');
  if (!arg.includes('/') && existsSync(named)) return named;
  throw new Error(`${arg}: no such dossier. Give the dossier.json path, its workspace directory, or a workspace name under .claude-plans (D find prints the active one)`);
}

function find(dir) {
  const root = plansRoot(dir);
  const all = existsSync(root)
    ? readdirSync(root).map((n) => join(root, n, 'dossier.json')).filter((f) => existsSync(f))
    : [];
  if (!all.length) return null;
  const top = git(join(dir, 'x'), ['rev-parse', '--show-toplevel']);
  const bound = all.filter((f) => load(f).execution?.repo === top);
  if (bound.length === 1) return bound[0];
  const branch = git(join(dir, 'x'), ['branch', '--show-current']) || '';
  const key = branch.match(/[A-Z][A-Z0-9]+-\d+/)?.[0];
  const byKey = key && all.filter((f) => f.includes(key.toLowerCase()) || load(f).meta.ticket === key);
  if (byKey?.length === 1) return byKey[0];
  return all.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

// What generic edits (set, merge, add, remove) may not change: approvals, the run state, and approved revisions.
function guarded(doc) {
  const approved = (doc.meta.approvals || []).map((a) => `${a.section}:${a.v}`);
  const revs = Object.fromEntries(VERSIONED.flatMap((sec) => (doc[sec]?.revisions || [])
    .filter((r) => approved.includes(`${sec}:${r.v}`)).map((r) => [`${sec} v${r.v}`, JSON.stringify(r)])));
  return { approvals: JSON.stringify(doc.meta.approvals || []), status: doc.meta.status, merged: doc.meta.merged, oversight: doc.meta.oversight, revs };
}

function checkGuarded(a, b) {
  if (a.approvals !== b.approvals) throw new Error('meta.approvals: write it with approve');
  if (a.merged !== b.merged) throw new Error('meta.merged: write it with merged');
  if (a.oversight !== b.oversight) throw new Error('meta.oversight: write it with mode');
  if (a.status !== b.status && ['executing', 'done'].includes(b.status) && !(a.status === 'executing' && b.status === 'done')) {
    throw new Error(`meta.status ${b.status}: use approve (first run) or resume (after a stop)`);
  }
  for (const [k, v] of Object.entries(a.revs)) {
    if (b.revs[k] !== v) throw new Error(`${k} is approved and cannot change; open a new revision with revise`);
  }
}

// Unattended runs leave an audit trail: every call a person would have made becomes a pending auto decision.
function autoDecision(doc, id, phase, title, decision, reversible) {
  doc.decisions = doc.decisions || [];
  if (doc.decisions.some((d) => d.id === id)) return;
  doc.decisions.push({ id, kind: 'auto', phase, title, decision, why: 'meta.oversight is auto; no person was asked', reversible, status: 'pending' });
}

const planApproved = (doc, v) => (doc.meta.approvals || []).some((a) => a.section === 'plan' && a.v === v);

// The only way back to executing after a stop; it refuses when the plan itself is not approved.
function resumeRun(doc) {
  const v = doc.execution?.planRev ?? doc.plan?.revisions.at(-1)?.v;
  if (!planApproved(doc, v)) throw new Error(`plan v${v} is not approved; run approve first`);
  if (doc.meta.status !== 'needs-you') throw new Error(`resume continues a stop (needs-you); meta.status is ${doc.meta.status}${doc.meta.status === 'planning' ? '. A section was revised: approve it, then approve the plan again' : ''}`);
  doc.meta.status = 'executing';
  return 'meta.status executing';
}

// The one way to switch modes, so the switch and its reason are on the record.
function setMode(doc, mode, reason) {
  const MODES = ['every-step', 'plan-check', 'auto'];
  if (!MODES.includes(mode)) throw new Error(`mode: one of ${MODES.join(', ')}`);
  if (typeof reason !== 'string' || !reason.trim()) throw new Error('mode: --reason "<who asked, in their words>" is required');
  const was = doc.meta.oversight;
  doc.meta.oversight = mode;
  doc.decisions = doc.decisions || [];
  doc.decisions.push({ id: `d-mode-${mode}-${(doc.decisions.length + 1)}`, kind: 'architectural', phase: doc.execution ? 'execution' : 'planning',
    title: `Oversight ${was} to ${mode}`, decision: `meta.oversight set to ${mode}.`, why: reason, status: 'locked' });
  return `meta.oversight ${was} -> ${mode}`;
}

// The run ends here: a merged PR. Only this command sets meta.merged.
function markMerged(doc, sha) {
  if (!/^[0-9a-f]{7,40}$/.test(sha || '')) throw new Error('merged: give the merge commit sha');
  if (!doc.meta.pr) throw new Error('merged: meta.pr is not set; ship opens the PR first');
  doc.meta.merged = sha;
  doc.meta.status = 'done';
  return `merged at ${sha}; meta.status done`;
}

function approve(doc, section, v, by = 'user') {
  if (by === 'auto' && doc.meta.oversight !== 'auto') throw new Error('approve --by auto needs meta.oversight auto (set it with: mode <dossier> auto --reason "<the user\'s words>")');
  if (!VERSIONED.includes(section)) throw new Error(`approve: section must be one of ${VERSIONED.join(', ')}`);
  const n = Number(String(v || '').replace(/^v/, ''));
  const latest = doc[section]?.revisions.at(-1)?.v;
  if (!latest) throw new Error(`${section}: not written`);
  if (n !== latest) throw new Error(`${section}: latest is v${latest}; an approval must name it (got ${v || 'nothing'})`);
  doc.meta.approvals = [...(doc.meta.approvals || []), { section, v: n, date: today(), by }];
  if (by === 'auto') autoDecision(doc, `d-auto-approve-${section}-v${n}`, section === 'plan' ? 'execution' : 'planning', `Approved ${section} v${n} without a person`, `${section} v${n} approved by the unattended run.`, 'easy');
  // Re-approving never clears a gate stop; only resume does.
  if (doc.meta.status !== 'needs-you') doc.meta.status = section === 'plan' ? 'executing' : 'planning';
  return `${section} v${n} approved by ${by}; meta.status ${doc.meta.status}`;
}

function init(dir, opts) {
  if (!opts.title) throw new Error('--title is required');
  const tools = join(dir, '.dossier');
  mkdirSync(tools, { recursive: true });
  const top = git(join(tools, 'x'), ['rev-parse', '--show-toplevel']);
  if (top && resolve(dir).startsWith(join(top, '.claude-plans'))) {
    const gi = join(top, '.gitignore');
    const cur = existsSync(gi) ? readFileSync(gi, 'utf8') : '';
    if (!/^\/?\.claude-plans\/?$/m.test(cur)) writeFileSync(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}.claude-plans/\n`);
  }
  // A copy per workspace, so a dossier keeps rendering with the version that wrote it.
  for (const f of ['dossier.mjs', 'dossier.schema.json', 'template.html', 'GUIDE.md']) {
    if (!existsSync(join(tools, f))) copyFileSync(join(HERE, f), join(tools, f));
  }
  const file = join(dir, 'dossier.json');
  if (existsSync(file)) return { file, created: false, errs: [] };
  const slug = (opts.slug || basename(resolve(dir)).replace(/^\d{4}-\d{2}-\d{2}-/, ''))
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '');
  const meta = { slug, title: opts.title, opened: today(), tier: opts.tier || 'full', oversight: opts.oversight || 'every-step', status: 'planning' };
  for (const [flag, key] of [['ticket', 'ticket'], ['ticket-url', 'ticketUrl'], ['repo', 'repo'], ['branch', 'branch']]) {
    if (opts[flag]) meta[key] = opts[flag];
  }
  const doc = { schema: 'dossier/1', meta, decisions: [] };
  writeFileSync(file, '{}');
  const errs = save(file, doc);
  return { file, created: true, errs };
}

function status(doc) {
  const latest = (name) => doc[name]?.revisions.at(-1);
  const m = doc.meta, out = [`${m.slug} · ${m.status} · tier ${m.tier} · oversight ${m.oversight}`];
  const fnd = doc.brief?.foundations;
  out.push(`brief: ${doc.brief ? 'written' : 'not written'}${fnd ? ` · foundations: ${fnd.kinds.join(', ') || `none (${fnd.reason})`}` : ''}`);
  for (const name of VERSIONED) {
    const rev = latest(name);
    if (!rev) { out.push(`${name}: not written`); continue; }
    let line = `${name}: v${rev.v} · ${rev.blocks.length} blocks · review: ${rev.review || 'none recorded'}`;
    if (name === 'plan') {
      const i = rev.blocks.findIndex((t) => t.gate !== 'auto');
      line += ` · first stop: ${i < 0 ? 'none' : `${rev.blocks[i].id} (${rev.blocks[i].gate})`}`;
    }
    out.push(line);
  }
  const pending = doc.decisions.filter((x) => x.kind === 'auto' && x.status === 'pending');
  out.push(`decisions: ${doc.decisions.length} · decided for you and pending: ${pending.length}${pending.length ? ` (${pending.map((x) => x.id).join(', ')})` : ''}`);
  const ex = doc.execution;
  if (ex) {
    const plan = doc.plan.revisions.find((r) => r.v === ex.planRev);
    const by = (s) => ex.tasks.filter((t) => t.status === s).map((t) => t.id);
    const next = plan.blocks.find((t) => !ex.tasks.some((x) => x.id === t.id && ['done', 'skipped'].includes(x.status)));
    out.push(`execution: plan v${ex.planRev} · ${by('done').length}/${plan.blocks.length} done${by('blocked').length ? ` · blocked: ${by('blocked').join(', ')}` : ''}`
      + ` · next: ${next ? next.id : 'none'} · deviations: ${ex.deviations.length}`
      + ` · checks failing: ${ex.verification.filter((x) => x.result === 'fail').length} · ${ex.finished ? `finished ${ex.finished}` : 'open'}`);
  } else out.push('execution: not started');
  return out.join('\n');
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

const USAGE = `usage: dossier.mjs <command> ...
  init     <workspace-dir> --title <t> [--slug s] [--ticket k] [--ticket-url u] [--tier t] [--oversight o] [--repo r] [--branch b]
  validate <dossier.json>
  build    <dossier.json> [--out <file.html>] [--open]
  status   <dossier.json>
  get      <dossier.json> <path>
  set      <dossier.json> <path> <value>      replace what is at the path
  merge    <dossier.json> <path> <object>     set some fields, keep the others
  add      <dossier.json> <path> <value>      append to the array at the path
  remove   <dossier.json> <path>
  revise   <dossier.json> <foundation|spec|plan> --reason <why>
  find     [repo-dir]                         print the active workspace's dossier.json (branch ticket key, else newest)
  approve  <dossier.json> <foundation|spec|plan> v<N> [--by <who>]   record an approval of the latest revision; plan sets meta.status executing
                                              --by auto only when meta.oversight is auto; it adds a pending auto decision
  mode     <dossier.json> <every-step|plan-check|auto> --reason <who asked>   switch oversight; auto = unattended
  resume   <dossier.json>                     continue after a stop (needs-you); refuses if the plan is not approved
  next-task <dossier.json> [--go <task-id>] [--repo <worktree>]   --repo on the first call binds the run to a worktree   claim the next task; JSON "state": ready | waiting | blocked | complete
  done     <dossier.json> <task-id> --commit <sha> [--note n] | --blocked <why> | --skipped <why>
  merged   <dossier.json> <merge-sha>          the PR merged: records the sha, sets meta.status done

path:  dotted keys; [n] is an index, [id] the item with that id, "latest" the newest revision.
       plan.latest.blocks[t3]   execution.tasks[t3]   decisions[d-queue-choice].status
value: JSON, or a bare string; @file reads JSON from a file, - from stdin.`;

function flags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) out[args[i].slice(2)] = args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[++i];
  }
  return out;
}

function fail(errs, tail) {
  console.error(errs.join('\n'));
  console.error(`\n${errs.length} problem(s)${tail}`);
  process.exit(1);
}

const [cmd, ...args] = process.argv.slice(2);
let [file, ...rest] = args;
const COMMANDS = ['init', 'validate', 'build', 'status', 'get', 'revise', 'next-task', 'done', 'approve', 'resume', 'mode', 'merged', 'find', ...Object.keys(EDITS)];
if (!COMMANDS.includes(cmd) || (!file && cmd !== 'find')) {
  console.error(USAGE);
  process.exit(2);
}

try {
  if (!['find', 'init'].includes(cmd)) file = dossierPath(file);
  if (cmd === 'find') {
    const f = find(resolve(file || '.'));
    if (!f) { console.error('dossier: no .claude-plans/*/dossier.json here'); process.exit(1); }
    console.log(f);
  } else if (cmd === 'init') {
    const r = init(file, flags(rest));
    if (r.errs.length) fail(r.errs, ` in ${r.file}`);
    console.log(`${r.created ? 'created' : 'exists'}: ${resolve(r.file)}\ntool: ${resolve(file, '.dossier', 'dossier.mjs')}`);
  } else if (cmd === 'validate') {
    const { errs } = validate(file);
    if (errs.length) fail(errs, ` in ${file}`);
    console.log(`ok: ${file}`);
  } else if (cmd === 'build') {
    const outFlag = rest.indexOf('--out');
    const out = outFlag >= 0 ? rest[outFlag + 1] : file.replace(/\.json$/, '') + '.html';
    const errs = build(file, out);
    if (errs.length) fail(errs, ` in ${file}; nothing was built`);
    console.log(`built: ${resolve(out)} (${Math.round(statSync(out).size / 1024)} KB)`);
    if (rest.includes('--open') && !process.stdout.isTTY) {
      console.log('not opened: --open needs a terminal; headless runs never open a browser');
    } else if (rest.includes('--open')) {
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
      spawn(opener, [resolve(out)], { detached: true, stdio: 'ignore', shell: process.platform === 'win32' }).unref();
    }
  } else if (cmd === 'status') {
    console.log(status(load(file)));
  } else if (cmd === 'get') {
    const { parent, key } = locate(load(file), rest[0] || '');
    const v = parent[key];
    if (v === undefined) throw new Error(`${rest[0]}: not set`);
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  } else {
    const doc = load(file);
    let done;
    let print;
    if (cmd === 'revise') {
      done = `${rest[0]} v${revise(doc, rest[0], flags(rest.slice(1)).reason)} opened`;
    } else if (cmd === 'next-task') {
      print = JSON.stringify(nextTask(doc, file, flags(rest)), null, 2);
    } else if (cmd === 'mode') {
      done = setMode(doc, rest[0], flags(rest.slice(1)).reason);
    } else if (cmd === 'merged') {
      done = markMerged(doc, rest[0]);
    } else if (cmd === 'resume') {
      done = resumeRun(doc);
    } else if (cmd === 'approve') {
      done = approve(doc, rest[0], rest[1], flags(rest.slice(2)).by || 'user');
    } else if (cmd === 'done') {
      if (!rest[0] || rest[0].startsWith('--')) throw new Error('missing task id');
      done = `${rest[0]} ${finishTask(doc, file, rest[0], flags(rest.slice(1)))}`;
    } else {
      if (!rest[0]) throw new Error('missing path');
      const before = guarded(doc);
      EDITS[cmd](doc, rest[0], cmd === 'remove' ? undefined : readValue(rest[1]));
      checkGuarded(before, guarded(doc));
      done = `${cmd} ${rest[0]}`;
    }
    const errs = save(file, doc);
    if (errs.length) fail(errs, `; ${file} was not changed`);
    console.log(print ?? `ok: ${done}`);
  }
} catch (e) {
  console.error(`dossier: ${e.message}`);
  process.exit(2);
}
