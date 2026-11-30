import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

/** Feedback round 1, end to end. Runs before smoke.spec.ts and never locks the week. */

const tokens = () =>
  JSON.parse(readFileSync(path.resolve(__dirname, '.tokens.json'), 'utf8')) as Record<'mum' | 'dad' | 'kid1' | 'kid2', string>;

async function as(browser: Browser, who: keyof ReturnType<typeof tokens>): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/m/${tokens()[who]}`);
  await page.waitForURL('**/');
  return page;
}

test('a kid opens a meal from its photo, reviews every meal and leaves a note', async ({ browser }) => {
  const kid = await as(browser, 'kid2');
  await kid.goto('/semaine');
  await expect(kid.getByText('Donne ton avis')).toBeVisible();

  // The photo opens the meal page.
  await kid.locator('[data-meal]').first().getByRole('link', { name: /^Voir / }).click();
  await kid.waitForURL('**/semaine/repas/**');
  await kid.goto('/semaine');

  // 👍 on every meal → "Tout est bon".
  const meals = kid.locator('[data-meal]');
  const count = await meals.count();
  for (let i = 0; i < count; i++) {
    const like = meals.nth(i).getByRole('button', { name: /J'aime/ });
    if ((await like.count()) === 0) continue;
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
  }
  // Votes are optimistic: reload until the server has recorded the last one.
  await expect(async () => {
    await kid.reload();
    await expect(kid.getByText('Tout est bon ✅')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await kid.goto('/');
  await expect(kid.getByText('Tout est bon ✅')).toBeVisible();

  // A wish for the next menu.
  await kid.goto('/semaine');
  await kid.getByPlaceholder(/j’ai du poulet à finir/).fill('des burgers !');
  await kid.getByRole('button', { name: 'Ajouter' }).click();
  await expect(kid.getByText('des burgers !')).toBeVisible();
});

test('a parent changes a meal from "La semaine" and can undo it', async ({ browser }) => {
  const mum = await as(browser, 'mum');
  await mum.goto('/semaine');
  const card = mum.locator('[data-meal]').nth(1);
  const before = (await card.locator('[data-dish-name]').innerText()).trim();
  await card.getByRole('button', { name: /Changer/ }).click();
  const sheet = mum.getByRole('dialog');
  await expect(sheet.getByText(/Remplacer/)).toBeVisible();
  const pick = sheet.locator('.grid button').nth(1);
  const picked = (await pick.locator('span').last().innerText()).trim();
  await pick.click();
  await expect(mum.getByText(/La famille sera prévenue/)).toBeVisible();
  await expect(mum.locator('[data-meal]').nth(1).locator('[data-dish-name]')).toHaveText(picked);
  await mum.getByRole('button', { name: 'Annuler' }).click();
  await expect(mum.locator('[data-meal]').nth(1).locator('[data-dish-name]')).toHaveText(before);

  // Kids don't get the pill.
  const kid = await as(browser, 'kid1');
  await kid.goto('/semaine');
  await expect(kid.getByRole('button', { name: /Changer/ })).toHaveCount(0);
});

test('locking with a pending proposal asks first; habits are in settings', async ({ browser }) => {
  const kid = await as(browser, 'kid1');
  await kid.goto('/semaine');
  await kid.locator('[data-meal]').nth(2).getByRole('button', { name: /Bof/ }).click();

  const mum = await as(browser, 'mum');
  await mum.goto('/chef');
  await expect(mum.getByText(/À décider/)).toBeVisible();
  await mum.getByRole('button', { name: /Valider la semaine/ }).click();
  await expect(mum.getByText(/en attente/)).toBeVisible();
  await expect(mum.getByRole('button', { name: /Garder les plats prévus et valider/ })).toBeVisible();
  await mum.keyboard.press('Escape');
  await expect(mum.getByRole('dialog')).toHaveCount(0);

  await mum.goto('/chef/reglages');
  await expect(mum.getByText('📌 Nos habitudes')).toBeVisible();
  await expect(mum.getByText('Dimanche soir')).toBeVisible();
});
