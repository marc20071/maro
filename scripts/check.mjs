// Offline sanity checks: syntax of every TS/TSX file (via the TypeScript compiler's parser) and relative/alias import resolution.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); let ts;
try { ts = require('typescript'); } catch { ts = require(process.env.TS_PATH || '/usr/lib/node_modules/typescript'); }
const root = path.resolve('src'); let bad = 0, files = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const exts = ['.ts', '.tsx', '.css', '.json'];
const resolves = (base) => [base, ...exts.map((e) => base + e), ...exts.map((e) => path.join(base, 'index' + e))].some((p) => fs.existsSync(p) && fs.statSync(p).isFile());
for (const f of walk(root).filter((f) => /\.tsx?$/.test(f))) {
  files++; const src = fs.readFileSync(f, 'utf8');
  const out = ts.transpileModule(src, { reportDiagnostics: true, fileName: f, compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  for (const d of out.diagnostics ?? []) { bad++; const { line } = ts.getLineAndCharacterOfPosition(d.file ?? ts.createSourceFile(f, src, 99), d.start ?? 0); console.log(`SYNTAX ${path.relative('.', f)}:${line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`); }
  for (const m of src.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) { const s = m[1]; let base = null; if (s.startsWith('@/')) base = path.join(root, s.slice(2)); else if (s.startsWith('.')) base = path.resolve(path.dirname(f), s); if (base && !resolves(base)) { bad++; console.log(`IMPORT ${path.relative('.', f)} -> ${s}`); } }
}
console.log(`${files} files checked, ${bad} problem(s)`); process.exit(bad ? 1 : 0);
