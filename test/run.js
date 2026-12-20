// Runs test/corpus.json against Sketch. Usage: TZ=UTC node test/run.js
const fs = require('fs');
const path = require('path');
const Sketch = new Function(fs.readFileSync(path.join(__dirname, '../src/sketch.js'), 'utf8') + '; return Sketch;')();
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'corpus.json'), 'utf8'));

let failed = 0;
cases.forEach((c, i) => {
  Sketch._templates = {};
  Sketch._compiled.clear();
  for (const [k, v] of Object.entries(c.templates || {})) Sketch.registerTemplate(k, v);
  const got = Sketch.render(c.tpl, c.data, c.layout ? { layout: c.layout } : {}).replaceAll('[Sketch error:', '[LiteView error:');
  if (got === c.expected) return;
  failed++;
  if (failed <= 10) console.log(`FAIL #${i}: ${c.tpl.slice(0, 200)}\n  expected: ${c.expected.slice(0, 300)}\n  got:      ${got.slice(0, 300)}`);
});
console.log(`${cases.length} cases, ${failed} failed`);
process.exit(failed ? 1 : 0);
