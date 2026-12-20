import { test, expect, type Page } from '@playwright/test';

/**
 * Visits every route signed out and as each demo role. Fails on an uncaught page error,
 * a console error from our own code, or an empty #root (the "blank page" failure).
 */
const PASSWORD = 'WarmRoute@2026';
const PUBLIC = ['/', '/language', '/signin', '/signin/citizen', '/signin/officer', '/signin/partner', '/live', '/promises', '/about', '/trust'];
const ROLES: Record<string, string[]> = {
  'citizen1@warmroute.demo': ['/home', '/report', '/community', '/sky', '/me'],
  'officer1@warmroute.demo': ['/officer', '/survey'],
  'manager1@warmroute.demo': ['/manager'],
  'donor1@warmroute.demo': ['/donate'],
  'authority@warmroute.demo': ['/insights', '/authority'],
  'admin@warmroute.demo': ['/admin'],
};

// Network noise from third parties or expected auth probes is not a crash.
const IGNORE = [/Failed to load resource/, /WebSocket is already in CLOSING/, /AWSAppSyncRealTimeProvider/];

function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORE.some((r) => r.test(m.text()))) problems.push(`console: ${m.text()}`);
  });
  return problems;
}

async function expectRendered(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
  const text = (await page.locator('#root').innerText()).trim();
  expect(text.length, `${path} rendered an empty #root`).toBeGreaterThan(20);
  await expect(page.getByText('Something went wrong'), `${path} hit the error boundary`).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('warmroute.lang', 'en'));
});

test('public routes render signed out', async ({ page }) => {
  const problems = watch(page);
  for (const path of PUBLIC) await expectRendered(page, path);
  await expect(page.locator('#root')).toBeVisible();
  await page.goto('/signin/citizen');
  await expect(page.getByRole('textbox', { name: 'Email' }).first()).toBeVisible({ timeout: 20_000 });
  expect(problems).toEqual([]);
});

for (const [email, paths] of Object.entries(ROLES)) {
  test(`routes render for ${email}`, async ({ page }) => {
    const problems = watch(page);
    await page.goto('/signin/citizen');
    await page.getByRole('textbox', { name: 'Email' }).first().fill(email);
    await page.getByRole('textbox', { name: 'Password' }).first().fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
    await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 30_000 });
    for (const path of paths) await expectRendered(page, path);
    expect(problems).toEqual([]);
  });
}
