import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Only the Reality edition is built; the fantasy edition is retired.
const edition = 'reality';
const target = resolve(root, 'src/components/art/manifest.generated.ts');

writeFileSync(target, `// Generated before bundling for the ${edition} edition.\nexport * from './manifest.${edition}';\n`);
console.log(`[art] selected ${edition} manifest`);
