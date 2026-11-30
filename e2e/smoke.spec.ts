import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

const tokens = () =>
  JSON.parse(readFileSync(path.resolve(__dirname, '.tokens.json'), 'utf8')) as Record<'mum' | 'dad' | 'kid1' | 'kid2', string>;

async function as(browser: Browser, who: keyof ReturnType<typeof tokens>): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/m/${tokens()[who]}`);
  await page.waitForURL('**/');
  return page;
}

test('a full week: kid reacts, boss picks the alternative and locks, kid sees it locked', async ({ browser }) => {
  // The kid opens their personal link: Today with the big Vote bar.
  const kid = await as(browser, 'kid1');
  await expect(kid.getByText('Salut Léo')).toBeVisible();
  await expect(kid.getByRole('link', { name: /Voter/ })).toBeVisible();

  // Votes 👎 on the first meal of next week.
  await kid.getByRole('link', { name: /Voter/ }).click();
  await kid.waitForURL('**/semaine');
  const firstMeal = kid.locator('[data-meal]').first();
  const mealName = (await firstMeal.locator('[data-dish-name]').innerText()).trim();
  await firstMeal.getByRole('button', { name: /Bof/ }).click();
  await expect(firstMeal.getByRole('button', { name: /Bof/ })).toHaveAttribute('aria-pressed', 'true');
  await kid.reload();
  await expect(kid.locator('[data-meal]').first().getByRole('button', { name: /Bof/ })).toHaveAttribute('aria-pressed', 'true');

  // The boss sees an alternative for that meal, picks it, and locks the week.
  const mum = await as(browser, 'mum');
  await mum.goto('/chef');
  const row = mum.locator('[data-chef-meal]').filter({ hasText: mealName }).first();
  await expect(row.getByRole('button', { name: /Choisir/ })).toBeVisible();
  await row.getByRole('button', { name: /Choisir/ }).click();
  await expect(mum.locator('[data-chef-meal]').filter({ hasText: mealName })).toHaveCount(0);
  await mum.getByRole('button', { name: /Valider la semaine/ }).click();
  // Other proposals may still be pending: the boss is asked first, and keeps the planned dishes.
  const keep = mum.getByRole('button', { name: /Garder les plats prévus et valider/ });
  if (await keep.isVisible().catch(() => false)) await keep.click();
  await expect(mum.getByText(/Menu validé/).first()).toBeVisible();

  // Back on the kid's phone: locked, reactions disabled.
  await kid.goto('/semaine');
  await expect(kid.getByText(/Menu validé/).first()).toBeVisible();
  await expect(kid.locator('[data-meal]').first().getByRole('button', { name: /J'aime/ })).toBeDisabled();
});

test('an invalid link shows a friendly French page', async ({ page }) => {
  await page.goto('/m/not-a-token');
  await expect(page.getByText('demande un nouveau lien')).toBeVisible();
});
