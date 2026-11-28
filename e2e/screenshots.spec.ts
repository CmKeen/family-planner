import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';

/** Visual check of every screen. Run with: SCREENSHOTS=1 npx playwright test screenshots */
test.skip(!process.env.SCREENSHOTS, 'screenshots only on demand');

const tokens = () => JSON.parse(readFileSync(path.resolve(__dirname, '.tokens.json'), 'utf8')) as Record<string, string>;
const out = (name: string) => path.resolve(__dirname, '../.superpowers/screens', `${name}.png`);

test('capture screens', async ({ browser }) => {
  const kid = await (await browser.newContext()).newPage();
  await kid.goto(`/m/${tokens().kid1}`);
  await kid.waitForURL('**/');
  await kid.waitForTimeout(800);
  await kid.screenshot({ path: out('1-today-kid') });
  await kid.goto('/semaine');
  await kid.screenshot({ path: out('2-semaine'), fullPage: false });
  const first = kid.locator('[data-meal]').first();
  await first.getByRole('button', { name: /Bof/ }).click();
  await kid.waitForTimeout(500);
  await kid.locator('[data-meal] a[href*="/semaine/repas/"]').first().click();
  await kid.waitForURL('**/semaine/repas/**');
  await kid.screenshot({ path: out('3-repas') });
  await kid.goto('/catalogue');
  await kid.screenshot({ path: out('4-catalogue') });
  await kid.goto('/absences');
  await kid.screenshot({ path: out('5-absences') });

  const mum = await (await browser.newContext()).newPage();
  await mum.goto(`/m/${tokens().mum}`);
  await mum.waitForURL('**/');
  await mum.goto('/chef');
  await mum.screenshot({ path: out('6-chef') });
  await mum.screenshot({ path: out('6b-chef-full'), fullPage: true });
  await mum.goto('/chef/reglages');
  await mum.screenshot({ path: out('7-reglages') });
});
