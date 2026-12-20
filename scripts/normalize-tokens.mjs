// One-off codemod for the design-system migration: snaps spacing to the 8-point scale,
// radii to sm/md/full, and legacy hex colours to the token values. Safe to re-run.
import fs from 'node:fs';
import path from 'node:path';

const SPACE = { '0.5': '1', '1.5': '2', '2.5': '2', '3': '4', '3.5': '4', '5': '6', '7': '8', '9': '8', '10': '12', '11': '12', '14': '16', '20': '24', '40': '32' };
const PREFIX = '(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)';
const spaceRe = new RegExp(`(^|[\\s"'\`{:!(])(-?${PREFIX})-(${Object.keys(SPACE).map((k) => k.replace('.', '\\.')).join('|')})(?=[\\s"'\`)}])`, 'g');
const RADIUS = [
  [/\brounded-\[(?:14|16|18|20|24)px\]/g, 'rounded-md'],
  [/\brounded-\[12px\]/g, 'rounded-sm'],
  [/\brounded-2xl\b/g, 'rounded-md'],
  [/\brounded-xl\b/g, 'rounded-sm'],
  [/\brounded-lg\b/g, 'rounded-sm'],
  [/\brounded-t\b(?!-)/g, 'rounded-t-md'],
];
const HEX = { '#F59E0B': '#FF8A3D', '#F97316': '#F06A1F', '#FBBF24': '#FFA766', '#22C55E': '#23C98E', '#93C5FD': '#9CC9FF', '#60A5FA': '#9CC9FF', '#EF4444': '#E5484D', '#DC2626': '#C93A3F', '#0B1426': '#070B18', '#121E36': '#0F1B33', '#F5EFE6': '#F4F6FB' };

let changed = 0;
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.(tsx?|css)$/.test(f) || f === 'tokens.css') continue;
    const before = fs.readFileSync(p, 'utf8');
    let s = before.replace(spaceRe, (_, lead, pre, n) => `${lead}${pre}-${SPACE[n]}`);
    for (const [re, to] of RADIUS) s = s.replace(re, to);
    for (const [from, to] of Object.entries(HEX)) s = s.replace(new RegExp(from, 'gi'), to);
    if (s !== before) { fs.writeFileSync(p, s); changed++; }
  }
}
walk('src');
console.log(`normalized ${changed} files`);
