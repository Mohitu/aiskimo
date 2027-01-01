import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MONETISATION_MOCKS } from '@/ssr/monetisationMock';

const outDir = '/tmp/monetisation-mocks';
mkdirSync(outDir, { recursive: true });
for (const mock of MONETISATION_MOCKS) {
  const html = mock.render();
  const path = join(outDir, `${mock.id}.html`);
  writeFileSync(path, html);
  console.log(`wrote ${path} (${html.length} bytes)`);
}
