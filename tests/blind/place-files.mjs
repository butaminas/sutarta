// The files of a blind item (JSON on stdin) into the project folder given. Never outside it.
import fs from 'node:fs';
import path from 'node:path';

const root = fs.realpathSync(process.argv[2]);
const item = JSON.parse(fs.readFileSync(0, 'utf8'));
for (const [name, text] of Object.entries(item.files || {})) {
  const file = path.resolve(root, name);
  if (!file.startsWith(root + path.sep) || name.split(/[\\/]/).includes('.git')) throw new Error(`not in the project: ${name}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode: /^#!/.test(text) ? 0o755 : 0o644 });
}
