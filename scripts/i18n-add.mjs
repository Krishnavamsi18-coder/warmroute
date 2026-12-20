// Merge new strings into both locales: node scripts/i18n-add.mjs strings.json
// strings.json: { "section.key": ["English", "हिन्दी"], ... }. Existing keys are overwritten.
import fs from 'node:fs';

const add = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const [file, idx] of [['src/locales/en.json', 0], ['src/locales/hi.json', 1]]) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [key, pair] of Object.entries(add)) {
    const parts = key.split('.');
    let node = data;
    for (const p of parts.slice(0, -1)) node = node[p] ??= {};
    node[parts.at(-1)] = pair[idx];
  }
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}
console.log(`added ${Object.keys(add).length} keys`);
