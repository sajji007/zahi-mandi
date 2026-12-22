// Puts the test version together in dist-preview/: same screens, same API, database in the browser.
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const o = 'dist-preview';
rmSync(o, { recursive: true, force: true }); mkdirSync(o + '/src', { recursive: true });
for (const f of ['app.js', 'core.js', 'admin.js', 'art.js', 'kinds.js', 'legal.js', 'style.css']) cpSync('public/' + f, `${o}/${f}`);
for (const f of ['index.html', 'local.js', 'sql-asm.js']) cpSync('preview/' + f, `${o}/${f}`);
cpSync('src/api.js', o + '/src/api.js'); cpSync('src/lib', o + '/src/lib', { recursive: true });
mkdirSync(o + '/public'); cpSync('public/kinds.js', o + '/public/kinds.js'); // push.js imports it from here
writeFileSync(o + '/migrations.js', 'export default ' + JSON.stringify(readdirSync('migrations').sort().map((f) => readFileSync('migrations/' + f, 'utf8')), null, 1) + ';\n');
