// Pure transforms only. The filtered-save caller owns bounded file reads,
// symlink checks, staging, safety snapshots, atomic replacement and rollback.
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function invalid() { throw new Error('Invalid or unsupported save JSON'); }

function validateJsonFieldRule(rule) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule) ||
      Object.keys(rule).some(k => !['file', 'fields'].includes(k)) ||
      typeof rule.file !== 'string' || !rule.file || rule.file.length > 250 ||
      /[\\:*?\0]/.test(rule.file) || rule.file.split('/').some(p => !p || p === '.' || p === '..') ||
      !Array.isArray(rule.fields) || !rule.fields.length || rule.fields.length > 256) invalid();
  const trie = new Map();
  for (const field of rule.fields) {
    if (!field || Object.keys(field).sort().join(',') !== 'path,type' ||
        !['boolean', 'number', 'string'].includes(field.type) ||
        !Array.isArray(field.path) || !field.path.length || field.path.length > 8 ||
        field.path.some(k => typeof k !== 'string' || !k || k.length > 160 ||
          /[\x00-\x1f*?]/.test(k) || FORBIDDEN.has(k))) invalid();
    let branch = trie;
    for (let i = 0; i < field.path.length; i++) {
      const key = field.path[i], last = i === field.path.length - 1;
      if (last) {
        if (branch.has(key)) invalid(); // Duplicate or overlapping selectors.
        branch.set(key, field.type);
      } else {
        if (branch.has(key) && !(branch.get(key) instanceof Map)) invalid();
        if (!branch.has(key)) branch.set(key, new Map());
        branch = branch.get(key);
      }
    }
  }
  return trie;
}

// A small strict parser retains token offsets instead of round-tripping the
// destination through JSON.parse/stringify (which could alter large IDs).
// Duplicate escaped keys, excessive nesting and malformed JSON fail closed.
function parse(input) {
  let text;
  if (Buffer.isBuffer(input)) {
    if (input.length > MAX_JSON_BYTES) invalid();
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input); } catch { invalid(); }
  } else if (typeof input === 'string' && Buffer.byteLength(input, 'utf8') <= MAX_JSON_BYTES) text = input;
  else invalid();
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, count = 0;
  const ws = () => { while (i < text.length && /[ \t\r\n]/.test(text[i])) i++; };
  const string = () => {
    const re = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
    re.lastIndex = i;
    const match = re.exec(text);
    if (!match) invalid();
    i = re.lastIndex;
    return JSON.parse(match[0]);
  };
  function value(depth) {
    if (depth > 64 || ++count > 100000) invalid();
    ws();
    const start = i;
    let type, entries;
    if (text[i] === '{' || text[i] === '[') {
      const object = text[i++] === '{', endChar = object ? '}' : ']';
      type = object ? 'object' : 'array';
      entries = new Map();
      ws();
      if (text[i] !== endChar) {
        let index = 0;
        while (true) {
          ws();
          const key = object ? string() : String(index++);
          if (object && (FORBIDDEN.has(key) || entries.has(key))) invalid();
          if (object) { ws(); if (text[i++] !== ':') invalid(); }
          entries.set(key, value(depth + 1));
          ws();
          if (text[i] === endChar) break;
          if (text[i++] !== ',') invalid();
        }
      }
      i++;
    } else if (text[i] === '"') { string(); type = 'string'; }
    else {
      const re = /(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
      re.lastIndex = i;
      const match = re.exec(text);
      if (!match) invalid();
      i = re.lastIndex;
      type = match[0] === 'null' ? 'null' : /^(true|false)$/.test(match[0]) ? 'boolean' : 'number';
    }
    return { start, end: i, type, entries };
  }
  const root = value(0);
  ws();
  if (i !== text.length || root.type !== 'object') invalid();
  return { text, root };
}

function scalar(doc, node, type) {
  if (node.type !== type) invalid();
  const v = JSON.parse(doc.text.slice(node.start, node.end));
  if (type === 'number' && (!Number.isFinite(v) || (Number.isInteger(v) && !Number.isSafeInteger(v)))) invalid();
  if (type === 'string' && v.length > 4096) invalid();
  return v;
}

function project(doc, trie, strict, allowEmpty = false) {
  let selected = 0;
  function visit(node, branch) {
    if (node.type !== 'object') invalid();
    if (strict && [...node.entries.keys()].some(k => !branch.has(k))) invalid();
    const result = Object.create(null);
    for (const [key, spec] of branch) {
      const child = node.entries.get(key);
      if (!child) continue;
      if (spec instanceof Map) {
        const nested = visit(child, spec);
        if (Object.keys(nested).length) result[key] = nested;
      } else { result[key] = scalar(doc, child, spec); selected++; }
    }
    return result;
  }
  const result = visit(doc.root, trie);
  if (!selected) {
    if (allowEmpty) return null;
    throw new Error('Save JSON contains no allowlisted progress');
  }
  return result;
}

function projectJsonFields(source, rule, { allowEmpty = false } = {}) {
  const trie = validateJsonFieldRule(rule);
  // Snapshotting a valid settings-only file is "no saves", including during a
  // pre-restore safety snapshot. Strict callers and incoming merges still fail.
  const projected = project(parse(source), trie, false, allowEmpty === true);
  if (projected === null) return null;
  const result = JSON.stringify(projected, null, 2) + '\n';
  if (Buffer.byteLength(result, 'utf8') > MAX_JSON_BYTES) invalid();
  return result;
}

// Null means a genuinely absent destination file, never a failed read. Missing
// incoming fields preserve destination progress. No settings/defaults/deletes
// are inferred. An unsanitized incoming document is rejected, not trusted.
function mergeJsonFields(destination, incoming, rule) {
  const trie = validateJsonFieldRule(rule);
  const payload = project(parse(incoming), trie, true);
  const doc = parse(destination === null ? '{}' : destination);
  const patches = [];
  function visit(node, values, branch) {
    if (node.type !== 'object') invalid();
    const additions = [];
    for (const key of Object.keys(values)) {
      if (!own(values, key)) invalid();
      const child = node.entries.get(key), spec = branch.get(key);
      if (!child) additions.push(JSON.stringify(key) + ':' + JSON.stringify(values[key]));
      else if (spec instanceof Map) visit(child, values[key], spec);
      else {
        scalar(doc, child, spec); // Do not overwrite an incompatible schema.
        patches.push({ start: child.start, end: child.end, text: JSON.stringify(values[key]) });
      }
    }
    if (additions.length) patches.push({ start: node.end - 1, end: node.end - 1,
      text: (node.entries.size ? ',' : '') + additions.join(',') });
  }
  visit(doc.root, payload, trie);
  let result = doc.text;
  for (const patch of patches.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, patch.start) + patch.text + result.slice(patch.end);
  }
  if (Buffer.byteLength(result, 'utf8') > MAX_JSON_BYTES) invalid();
  return result;
}

module.exports = { MAX_JSON_BYTES, validateJsonFieldRule, projectJsonFields, mergeJsonFields };
