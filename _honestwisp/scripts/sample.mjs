// Writes sample plans to out/ so the finished document can be inspected.
import { mkdir, writeFile } from 'node:fs/promises';
import { buildPlan } from '../src/plan.mjs';
import { toBuffer } from '../src/docx.mjs';
import { soloSample, officeSample } from '../test/fixtures.mjs';

await mkdir('out', { recursive: true });
for (const [name, a] of [['solo', soloSample()], ['office', officeSample()]]) {
  await writeFile(`out/${name}.docx`, await toBuffer(buildPlan(a)));
  console.log(`out/${name}.docx`);
}
