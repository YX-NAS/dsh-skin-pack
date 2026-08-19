#!/usr/bin/env node
/**
 * dsh-skin-pack 构建脚本（零依赖，仅用 Node 内置）。
 *
 * 产出 dist/client.js —— 客户端单文件 bundle，形如：
 *   window.__ModuleLoader__.load({ id: 'dsh-skin-pack', factory: (require) => {...} })
 *
 * 客户端 bundle 的运行时约束（见 src/client.js 头注）：
 *   - 只能 import 本地模块（本脚本按依赖拓扑内联进 __registry）；
 *   - 只能 import seed 模块（react 等，见 SEED_MODULES，运行时由 factory 的
 *     require 参数提供，本脚本转成 __require(...)）；
 *   - 禁止 import 其他 npm 包（会直接报错，强制「外部依赖必须打进 bundle」）。
 *
 * 用法：
 *   node scripts/build-client.mjs            # 构建 dist/client.js
 *   node scripts/build-client.mjs --check    # 构建 + Node 冒烟（加载产物并断言导出）
 *   node scripts/build-client.mjs --watch    # 监听 src 变化自动重建
 */
import { readFileSync, writeFileSync, mkdirSync, watch } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = join(ROOT, 'src', 'client.js');
const OUT = join(ROOT, 'dist', 'client.js');

/** 平台 seed 模块（浏览器模块表内置；与 shell bundle 的 staticModules 对齐）。 */
const SEED_MODULES = new Set([
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-runtime/client',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-web-react',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-attachment',
  '@deepseek-ai/dsh-client-schema-form'
]);

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

/** 规范化模块 id：相对 entry 目录的 posix 路径，前缀 './'。 */
function moduleId(file) {
  const rel = posix.relative(dirname(ENTRY), file).split('\\').join('/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** 从 import specifier 解析出目标文件（相对当前文件）。 */
function resolveLocal(fromFile, spec) {
  return resolve(dirname(fromFile), spec);
}

/**
 * 转换模块体：
 *  - import { a as b, c } from './x.js' → const { a: b, c } = __registry['./x.js'];
 *    （外部 seed → __require('react')）
 *  - export const X = … / export function X(…) → 保留局部声明，末尾追加 exports.X = X;
 *  - export { a, b as c } → 末尾追加 exports.a = a; exports.c = b;
 * @returns {{ body: string, deps: string[] }} deps = 本地模块绝对路径列表。
 */
function transformModule(source, file) {
  const deps = [];
  let body = source;
  // 1) import 语句（单/多行皆可，仅顶层）
  body = body.replace(/^import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?/gm, (match, names, spec) => {
    const bindings = names
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const m = /^(?:([A-Za-z_$][\w$]*)\s+as\s+)?([A-Za-z_$][\w$]*)$/.exec(part);
        if (m === null) throw new Error(`build: 无法解析 import 绑定 "${part}" in ${file}`);
        return m[1] === void 0 ? m[2] : `${m[1]}: ${m[2]}`;
      })
      .join(', ');
    if (spec.startsWith('.') || spec.startsWith('/')) {
      const target = resolveLocal(file, spec);
      deps.push(target);
      return `const { ${bindings} } = __registry[${JSON.stringify(moduleId(target))}];`;
    }
    if (!SEED_MODULES.has(spec)) {
      throw new Error(`build: ${file} import "${spec}" 不在 seed 白名单内 —— 客户端 bundle 只能依赖本地模块或 seed 模块（react 等），其他依赖必须打进 bundle`);
    }
    return `const { ${bindings} } = __require(${JSON.stringify(spec)});`;
  });
  // 2) 收集导出名，保留局部声明
  const exportsAssignments = [];
  body = body.replace(/^export\s+function\s+([A-Za-z_$][\w$]*)\s*\(/gm, (match, name) => {
    exportsAssignments.push(`exports.${name} = ${name};`);
    return `function ${name}(`;
  });
  body = body.replace(/^export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm, (match, kind, name) => {
    exportsAssignments.push(`exports.${name} = ${name};`);
    return `${kind} ${name} =`;
  });
  body = body.replace(/^export\s*\{([\s\S]*?)\}\s*;?/gm, (match, names) => {
    const parts = names
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(part);
        if (m === null) throw new Error(`build: 无法解析 export 列表 "${part}" in ${file}`);
        exportsAssignments.push(`exports.${m[2] ?? m[1]} = ${m[1]};`);
        return '';
      });
    return parts.join('');
  });
  // 3) 其它 export 形式（default / * as）→ 教学报错
  if (/^export\s+(default|\*)/m.test(body)) {
    throw new Error(`build: ${file} 使用了 default/namespace export —— 客户端图只允许具名导出`);
  }
  // 4) 末尾追加导出赋值
  if (exportsAssignments.length > 0) {
    body = `${body}\n${exportsAssignments.join('\n')}`;
  }
  return { body, deps };
}

/** 拓扑收集：file → 转换后的模块体（依赖先序）。 */
function collect(file, seen, order, bodies) {
  const source = readFileSync(file, 'utf8');
  const { body, deps } = transformModule(source, file);
  bodies.set(file, body);
  for (const target of deps) {
    if (seen.has(target)) continue;
    seen.add(target);
    collect(target, seen, order, bodies);
  }
  order.push(file);
}

/** 组装 dist/client.js。 */
function build() {
  const seen = new Set([ENTRY]);
  const order = [];
  const bodies = new Map();
  collect(ENTRY, seen, order, bodies);
  // order 是 DFS 后序：依赖先于依赖者入列 → 直接按序发射即依赖先序
  const registry = order
    .filter((file) => file !== ENTRY)
    .map((file) => `  __registry[${JSON.stringify(moduleId(file))}] = (function () {\n    var exports = {};\n${indent(bodies.get(file), 4)}\n    return exports;\n  })();`)
    .join('\n');
  const entryBody = bodies.get(ENTRY);
  const output = `/* dsh-skin-pack client bundle — generated by scripts/build-client.mjs; do not edit. */
window.__ModuleLoader__.load({
  id: ${JSON.stringify(pkg.name)},
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    const __registry = {};
    const __require = (id) => require(id);
${registry}
${indent(entryBody, 4)}
    return module.exports;
  }
});
`;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, output);
  return OUT;
}

function indent(text, spaces) {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line === '' ? line : `${pad}${line}`))
    .join('\n');
}

/** 冒烟：在 Node 里加载产物（window/__ModuleLoader__ 垫片），断言导出形状。 */
function smokeCheck(out) {
  const source = readFileSync(out, 'utf8');
  let registered = null;
  const windowShim = {
    __ModuleLoader__: {
      load(entry) {
        registered = entry;
      }
    }
  };
  const context = vm.createContext({
    window: windowShim,
    console,
    setTimeout,
    clearTimeout
  });
  vm.runInContext(source, context, { filename: out });
  if (registered === null) throw new Error('smoke: __ModuleLoader__.load 未被调用');
  if (registered.id !== pkg.name) throw new Error(`smoke: bundle id 应为 "${pkg.name}"，实际 "${registered.id}"`);
  const factory = registered.factory;
  if (typeof factory !== 'function') throw new Error('smoke: factory 不是函数');
  const requireStub = (id) => {
    if (!SEED_MODULES.has(id)) throw new Error(`smoke: 运行时 require 了非 seed 模块 "${id}"`);
    return new Proxy(
      {},
      {
        get: (target, key) => {
          if (typeof key !== 'string') return void 0;
          return () => {};
        }
      }
    );
  };
  const mod = factory(requireStub);
  if (typeof mod.apply !== 'function') throw new Error('smoke: 导出缺少 apply()');
  if (!Array.isArray(mod.inject) || !mod.inject.includes('theme')) {
    throw new Error(`smoke: 导出 inject 异常: ${JSON.stringify(mod.inject)}`);
  }
  console.log(`smoke OK: id=${registered.id} inject=[${mod.inject.join(', ')}]`);
}

const args = process.argv.slice(2);
if (args.includes('--check')) {
  const out = build();
  smokeCheck(out);
  console.log(`built ${out}`);
} else if (args.includes('--watch')) {
  build();
  console.log(`watching ${join(ROOT, 'src')} …`);
  watch(join(ROOT, 'src'), { recursive: true }, () => {
    try {
      build();
      console.log(`rebuilt ${new Date().toLocaleTimeString()}`);
    } catch (error) {
      console.error(error.message);
    }
  });
  setInterval(() => {}, 1 << 30);
} else {
  build();
  console.log(`built ${OUT}`);
}
