import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT_DIR, 'js');

const EXPECTED_MODAL_IDS = [
  'calendarModal',
  'editModal',
  'mealEditModal',
  'sleepEditModal',
  'checklistEditModal',
  'actionLogEditModal',
  'dayLogAddModal',
  'healthEditModal'
];

const BUILTIN_INLINE_CALLS = new Set([
  'if',
  'return',
  'document',
  'window',
  'event',
  'this',
  'Math',
  'Number',
  'String',
  'Boolean'
]);

function walkJsFiles(dir, result = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(fullPath, result);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      result.push(fullPath);
    }
  }
  return result;
}

function existsWithExactCase(targetPath) {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) return false;

  const rel = path.relative(ROOT_DIR, resolved);
  if (rel.startsWith('..')) return false;

  let cur = ROOT_DIR;
  for (const segment of rel.split(path.sep)) {
    const names = fs.readdirSync(cur);
    if (!names.includes(segment)) return false;
    cur = path.join(cur, segment);
  }
  return true;
}

function extractBalancedObjectKeys(source, startIndex) {
  const braceStart = source.indexOf('{', startIndex);
  if (braceStart === -1) return [];

  let depth = 0;
  let end = -1;
  for (let i = braceStart; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return [];

  const body = source.slice(braceStart + 1, end);
  const cleaned = body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

  const keys = [];
  for (const rawPart of cleaned.split(',')) {
    const part = rawPart.trim();
    if (!part || part.startsWith('...')) continue;
    const keyMatch = part.match(/^([A-Za-z_$][A-Za-z0-9_$]*)(?:\s*:|$)/);
    if (keyMatch) keys.push(keyMatch[1]);
  }
  return keys;
}

function extractInlineHandlerNames(content) {
  const names = new Set();
  const attrRegex = /\bon(?:click|submit|change|input|keydown)="([^"]*)"/g;
  let attrMatch;
  while ((attrMatch = attrRegex.exec(content)) !== null) {
    const expr = attrMatch[1];
    // Remove template interpolations like ${clickHandler} or ${log.id}
    const stripped = expr.replace(/\$\{[^}]*\}/g, ' ');
    // Remove dotted calls like event.stopPropagation() or document.getElementById()
    const withoutMemberCalls = stripped.replace(/\b[A-Za-z_$][A-Za-z0-9_$]*\s*\.\s*[A-Za-z_$][A-Za-z0-9_$]*\s*\(/g, ' (');
    const fnRegex = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;
    let fnMatch;
    while ((fnMatch = fnRegex.exec(withoutMemberCalls)) !== null) {
      const fnName = fnMatch[1];
      if (!BUILTIN_INLINE_CALLS.has(fnName)) {
        names.add(fnName);
      }
    }
  }
  return names;
}

function collectRegisteredWindowHandlers(jsFiles) {
  const registered = new Set();

  const mainPath = path.join(JS_DIR, 'main.js');
  const mainSource = fs.readFileSync(mainPath, 'utf8');
  const assignIdx = mainSource.indexOf('Object.assign(window');
  if (assignIdx !== -1) {
    for (const key of extractBalancedObjectKeys(mainSource, assignIdx)) {
      registered.add(key);
    }
  }

  for (const filePath of jsFiles) {
    const src = fs.readFileSync(filePath, 'utf8');
    let searchFrom = 0;
    while (true) {
      const matchIdx = src.indexOf('windowHandlers', searchFrom);
      if (matchIdx === -1) break;
      const tail = src.slice(matchIdx, matchIdx + 30);
      if (/^windowHandlers\s*[:=]\s*\{/.test(tail)) {
        for (const key of extractBalancedObjectKeys(src, matchIdx)) {
          registered.add(key);
        }
      }
      searchFrom = matchIdx + 'windowHandlers'.length;
    }
  }

  return registered;
}

test('all relative JS module imports/exports use .js extension and match exact file case', () => {
  const jsFiles = walkJsFiles(JS_DIR);
  assert.ok(jsFiles.length > 0, 'Expected JS files under js/');

  const specifierRegex = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const failures = [];

  for (const filePath of jsFiles) {
    const src = fs.readFileSync(filePath, 'utf8');
    let match;
    while ((match = specifierRegex.exec(src)) !== null) {
      const spec = match[1];
      if (spec.startsWith('http://') || spec.startsWith('https://')) continue;
      if (!spec.startsWith('./') && !spec.startsWith('../')) {
        failures.push(`${path.relative(ROOT_DIR, filePath)} -> non-relative import "${spec}"`);
        continue;
      }
      if (!spec.endsWith('.js')) {
        failures.push(`${path.relative(ROOT_DIR, filePath)} -> missing .js extension "${spec}"`);
        continue;
      }
      const resolved = path.resolve(path.dirname(filePath), spec);
      if (!existsWithExactCase(resolved)) {
        failures.push(`${path.relative(ROOT_DIR, filePath)} -> unresolved or case-mismatched "${spec}"`);
      }
    }
  }

  assert.deepEqual(failures, [], `Broken module imports:\n${failures.join('\n')}`);
});

test('all inline HTML event handlers are registered on window', () => {
  const jsFiles = walkJsFiles(JS_DIR);
  const registered = collectRegisteredWindowHandlers(jsFiles);

  const htmlTargets = [path.join(ROOT_DIR, 'index.html'), ...jsFiles];
  const missing = [];

  for (const filePath of htmlTargets) {
    const src = fs.readFileSync(filePath, 'utf8');
    const called = extractInlineHandlerNames(src);
    for (const fnName of called) {
      if (!registered.has(fnName)) {
        missing.push(`${path.relative(ROOT_DIR, filePath)} -> ${fnName}`);
      }
    }
  }

  assert.deepEqual(missing, [], `Unregistered inline handlers:\n${missing.join('\n')}`);
});

test('all 8 expected modals exist in markup and are registered with modalManager', () => {
  const jsFiles = walkJsFiles(JS_DIR);
  const combinedJs = jsFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');

  for (const modalId of EXPECTED_MODAL_IDS) {
    const markupMatches = combinedJs.match(new RegExp(`id="${modalId}"`, 'g')) || [];
    assert.equal(
      markupMatches.length,
      1,
      `Expected modal markup id="${modalId}" exactly once, found ${markupMatches.length}`
    );

    const hasDirectRegister = new RegExp(`registerModal\\(\\s*['"]${modalId}['"]`).test(combinedJs);
    const hasDescriptorRegister = new RegExp(`id\\s*:\\s*['"]${modalId}['"]`).test(combinedJs);
    assert.ok(
      hasDirectRegister || hasDescriptorRegister,
      `Modal "${modalId}" is not registered via registerModal or feature modal descriptor`
    );
  }
});

test('js module graph has no circular dependencies', () => {
  const jsFiles = walkJsFiles(JS_DIR);
  const specifierRegex = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const graph = new Map();

  for (const filePath of jsFiles) {
    const src = fs.readFileSync(filePath, 'utf8');
    const deps = [];
    let match;
    while ((match = specifierRegex.exec(src)) !== null) {
      const spec = match[1];
      if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
      deps.push(path.resolve(path.dirname(filePath), spec));
    }
    graph.set(path.resolve(filePath), deps);
  }

  const state = new Map(); // 0=unvisited, 1=visiting, 2=visited
  const cycles = [];

  function dfs(node, stack) {
    state.set(node, 1);
    stack.push(node);
    for (const next of graph.get(node) || []) {
      const nextState = state.get(next) || 0;
      if (nextState === 1) {
        const startIdx = stack.indexOf(next);
        const cyclePath = [...stack.slice(startIdx), next]
          .map(p => path.relative(ROOT_DIR, p))
          .join(' -> ');
        cycles.push(cyclePath);
      } else if (nextState === 0 && graph.has(next)) {
        dfs(next, stack);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const node of graph.keys()) {
    if (!state.get(node)) dfs(node, []);
  }

  assert.deepEqual(cycles, [], `Circular dependencies detected:\n${cycles.join('\n')}`);
});

function collectExportedNames(filePath, cache = new Map(), visiting = new Set()) {
  const resolved = path.resolve(filePath);
  if (cache.has(resolved)) return cache.get(resolved);
  if (visiting.has(resolved)) return new Set();
  visiting.add(resolved);

  const src = fs.readFileSync(resolved, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  const names = new Set();

  // export function/const/let/var/class NAME
  const declRe = /\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = declRe.exec(src)) !== null) {
    names.add(m[1]);
  }

  // export { a, b as c } [from '...']
  const braceRe = /\bexport\s*\{([^}]*)\}(?:\s*from\s*['"][^'"]+['"])?/g;
  while ((m = braceRe.exec(src)) !== null) {
    for (const part of m[1].split(',')) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const aliasMatch = cleaned.match(/^[A-Za-z_$][A-Za-z0-9_$]*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
      names.add(aliasMatch ? aliasMatch[1] : cleaned);
    }
  }

  // export * from './...'
  const starRe = /\bexport\s*\*\s*from\s*['"]([^'"]+)['"]/g;
  while ((m = starRe.exec(src)) !== null) {
    const spec = m[1];
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const target = path.resolve(path.dirname(resolved), spec);
      if (fs.existsSync(target)) {
        for (const n of collectExportedNames(target, cache, visiting)) {
          names.add(n);
        }
      }
    }
  }

  visiting.delete(resolved);
  cache.set(resolved, names);
  return names;
}

test('all named relative imports match actual exports in target modules', () => {
  const jsFiles = walkJsFiles(JS_DIR);
  const exportCache = new Map();
  const failures = [];
  const importRe = /\b(?:import|export)\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;

  for (const filePath of jsFiles) {
    const src = fs.readFileSync(filePath, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    let m;
    while ((m = importRe.exec(src)) !== null) {
      const spec = m[2];
      if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
      const target = path.resolve(path.dirname(filePath), spec);
      if (!fs.existsSync(target)) continue;
      const targetExports = collectExportedNames(target, exportCache);

      for (const part of m[1].split(',')) {
        const cleaned = part.trim();
        if (!cleaned) continue;
        const importedName = cleaned.split(/\s+as\s+/)[0].trim();
        if (!targetExports.has(importedName)) {
          failures.push(`${path.relative(ROOT_DIR, filePath)} imports missing "${importedName}" from "${spec}"`);
        }
      }
    }
  }

  assert.deepEqual(failures, [], `Missing named exports:\n${failures.join('\n')}`);
});
