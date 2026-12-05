import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { resetTestDatabase } from './helpers/db';

const OWNER_EMAIL = 'owner@example.com';
const OWNER_NAME = 'Asha Owner';
const OWNER_PASS = 'StrongPassword123!';

test.describe('Tracker E2E Full User Journey', () => {
  test.beforeAll(async () => {
    await resetTestDatabase();
  });

  test('setup, login, CRUD + undo, refresh persistence, budgets, recurring prefill, Excel/JSON backup & restore, offline draft, keyboard & 375px mobile audit', async ({
    page,
  }) => {
    // 1. First-run setup
    await page.goto('/');
    await expect(page).toHaveURL(/\/setup$/);
    await page.getByLabel('Email').fill(OWNER_EMAIL);
    await page.getByLabel('Display Name').fill(OWNER_NAME);
    await page.getByLabel(/Password/i).fill(OWNER_PASS);
    await page.getByRole('button', { name: /Create Owner Account/i }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(/Hello, Asha Owner/i)).toBeVisible();
    await expect(page.getByText('PostgreSQL Connected')).toBeVisible();

    // 2. Sign out and sign back in via LoginPage
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email').fill(OWNER_EMAIL);
    await page.getByLabel('Password').fill(OWNER_PASS);
    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/settings$/);

    // 3. Add expense and verify persistence across reload
    await page.getByRole('link', { name: 'Add Expense' }).first().click();
    await expect(page).toHaveURL(/\/expenses\/new$/);

    await page.getByLabel(/Total Amount/i).fill('245.50');
    await page.getByLabel(/Item \/ Product/i).fill('Artisan Filter Coffee');
    await page.getByLabel(/Merchant/i).fill('Blue Tokai');
    await page.getByLabel(/Tags/i).fill('coffee, morning');
    await page.getByRole('button', { name: /Save & return/i }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Artisan Filter Coffee')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Artisan Filter Coffee')).toBeVisible();

    // 4. Transactions: edit, soft-delete, and Undo restore
    await page.getByRole('link', { name: 'Transactions' }).click();
    await expect(page).toHaveURL(/\/transactions$/);
    await expect(page.getByText('Artisan Filter Coffee').first()).toBeVisible();

    await page.getByRole('button', { name: 'Edit Artisan Filter Coffee' }).click();
    await page.getByLabel(/Total Amount/i).fill('295.00');
    await page.getByRole('button', { name: /Save Changes/i }).click();
    await expect(page.getByText('₹295.00').first()).toBeVisible();

    // Soft-delete + Undo
    await page.getByRole('button', { name: 'Delete Artisan Filter Coffee' }).click();
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByText('No expenses recorded yet')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Artisan Filter Coffee').first()).toBeVisible();

    // 5. Budgets: configure overall budget and check status badge
    await page.getByRole('link', { name: 'Budgets' }).click();
    await page.getByLabel(/Monthly Limit/i).fill('1000.00');
    await page.getByRole('button', { name: /Save Budget/i }).click();
    await expect(page.locator('strong', { hasText: 'Overall Monthly Budget' })).toBeVisible();
    await expect(page.getByText(/On track \(29\.5%\)/i)).toBeVisible();

    // 6. Recurring: create template, prefill ExpenseForm, explicit save
    await page.getByRole('link', { name: 'Recurring' }).click();
    await page.getByLabel(/^Name \*/i).fill('Fiber Broadband');
    await page.getByLabel(/Typical Amount/i).fill('799.00');
    await page.getByRole('button', { name: /Create Template/i }).click();
    await expect(page.getByText('Fiber Broadband')).toBeVisible();

    await page.getByRole('button', { name: /Add as expense/i }).click();
    await expect(page).toHaveURL(/\/expenses\/new$/);
    await expect(page.getByLabel(/Item \/ Product/i)).toHaveValue('Fiber Broadband');
    await page.getByRole('button', { name: /Save & return/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Fiber Broadband').first()).toBeVisible();

    // 7. Reports: Download ExpenseTracker.xlsx and JSON backup, then restore after clear
    await page.getByRole('link', { name: 'Reports & Excel' }).click();
    const [xlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download latest Excel/i }).click(),
    ]);
    expect(xlsxDownload.suggestedFilename()).toBe('ExpenseTracker.xlsx');
    const xlsxPath = await xlsxDownload.path();
    expect(xlsxPath).toBeTruthy();
    const xlsxStat = await fs.stat(xlsxPath!);
    expect(xlsxStat.size).toBeGreaterThan(1000);

    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download JSON backup/i }).click(),
    ]);
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();

    // Clear data in Settings, then restore from JSON backup on Reports
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByLabel(/Confirm Password/i).fill(OWNER_PASS);
    await page.getByLabel(/Type DELETE to confirm/i).fill('DELETE');
    await page.getByRole('button', { name: /Clear My Data/i }).click();
    await expect(page.getByText(/All application records for your account were cleared/i)).toBeVisible();

    await page.getByRole('link', { name: 'Reports & Excel' }).click();
    await page.locator('#import-file-input').setInputFiles(jsonPath!);
    await expect(page.getByText(/New: 2/i)).toBeVisible();
    await page.getByRole('button', { name: /Commit Import/i }).click();
    await expect(page.getByText(/Import complete/i)).toBeVisible();

    // 8. API-down draft preservation
    await page.getByRole('link', { name: 'Add Expense' }).first().click();
    await page.route('**/api/expenses', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ status: 503, body: 'Service Unavailable' });
      } else {
        await route.continue();
      }
    });
    await page.getByLabel(/Total Amount/i).fill('120.00');
    await page.getByLabel(/Item \/ Product/i).fill('Offline Draft Snack');
    await page.getByRole('button', { name: /Save & return/i }).click();

    await expect(page.getByText('Draft — not saved to PostgreSQL')).toBeVisible();
    await expect(page.getByLabel(/Item \/ Product/i)).toHaveValue('Offline Draft Snack');
    await page.unroute('**/api/expenses');

    // Keyboard navigation sanity check (Escape closes dialog cleanly)
    await page.keyboard.press('Tab');
    await page.getByRole('button', { name: /Cancel/i }).click();
    const discardDialog = page.getByRole('dialog');
    await expect(discardDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(discardDialog).toBeHidden();

    // Discard unsaved draft changes via dialog and verify return to previous page
    await page.getByRole('button', { name: /Cancel/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Discard/i }).click();
    await expect(page).toHaveURL(/\/reports$/);

    // 9. Mobile (375px) horizontal overflow audit across key routes
    await page.setViewportSize({ width: 375, height: 812 });
    for (const route of ['/', '/transactions', '/analytics', '/budgets', '/recurring', '/reports', '/settings']) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Expected no horizontal overflow on ${route} at 375px width`).toBe(false);
    }
  });
});
