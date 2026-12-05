import { getTodayInTimeZone, shiftMonth } from '@tracker/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { isTestDatabaseReachable, resetDatabase, setupAuthenticatedAgent } from './helpers/db.js';

describe('Analytics API integration (Milestone 3)', async () => {
  const dbReady = await isTestDatabaseReachable();
  const app = createApp({ authRateLimitMax: 100 });

  beforeAll(() => {
    if (!dbReady) {
      throw new Error('PostgreSQL 17 test database is not reachable.');
    }
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('handles zero-spend state without NaN/Infinity or fabricated metrics', async () => {
    const { agent } = await setupAuthenticatedAgent(app);

    const summary = await agent.get('/api/analytics/summary?preset=this_month');
    expect(summary.status).toBe(200);
    expect(summary.body.timezone).toBe('Asia/Kolkata');
    expect(summary.body.kpis.todayTotalMinor).toBe(0);
    expect(summary.body.kpis.monthTotalMinor).toBe(0);
    expect(summary.body.kpis.periodTotalMinor).toBe(0);
    expect(summary.body.kpis.periodDeltaPercent).toBeNull();
    expect(summary.body.kpis.highestSpendingDay).toBeNull();
    expect(summary.body.categoryBreakdown).toEqual([]);
    expect(summary.body.paymentMethodBreakdown).toEqual([]);

    const trends = await agent.get('/api/analytics/trends?preset=this_month&months=6');
    expect(trends.status).toBe(200);
    expect(trends.body.monthly).toHaveLength(6);
    expect(trends.body.monthly.every((m: { totalMinor: number }) => m.totalMinor === 0)).toBe(true);
  });

  it('reconciles exact minor units, excludes soft-deleted rows, and respects Asia/Kolkata month boundaries', async () => {
    const { agent, csrfToken, categories } = await setupAuthenticatedAgent(app);
    const todayIst = getTodayInTimeZone('Asia/Kolkata');
    const thisMonth = todayIst.slice(0, 7);
    const prevMonth = shiftMonth(thisMonth, -1);

    const food = categories.find((c) => c.name === 'Food & Dining') ?? categories[0]!;
    const bills = categories.find((c) => c.name === 'Bills & Utilities') ?? categories[1]!;

    // Current month expenses
    const e1 = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: todayIst,
        itemName: 'Lunch',
        amountMinor: 35050,
        categoryId: food.id,
        paymentMethod: 'UPI',
        merchant: 'Udupi Palace',
      });
    const e2 = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: `${thisMonth}-01`,
        itemName: 'Internet Bill',
        amountMinor: 99900,
        categoryId: bills.id,
        paymentMethod: 'Net banking',
        merchant: 'ACT Fibernet',
      });
    // Soft-deleted item must not be counted
    const eDeleted = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: todayIst,
        itemName: 'Mistake Entry',
        amountMinor: 500000,
        categoryId: food.id,
        paymentMethod: 'Cash',
      });
    await agent
      .delete(`/api/expenses/${eDeleted.body.item.id}`)
      .set('X-CSRF-Token', csrfToken);

    // Previous month expense for MoM comparison
    await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: `${prevMonth}-15`,
        itemName: 'Prior Month Groceries',
        amountMinor: 100000,
        categoryId: food.id,
        paymentMethod: 'UPI',
      });

    expect(e1.status).toBe(201);
    expect(e2.status).toBe(201);

    const summary = await agent.get('/api/analytics/summary?preset=this_month');
    expect(summary.status).toBe(200);
    expect(summary.body.kpis.todayTotalMinor).toBe(35050);
    expect(summary.body.kpis.monthTotalMinor).toBe(35050 + 99900);
    expect(summary.body.kpis.periodTotalMinor).toBe(35050 + 99900);
    expect(summary.body.kpis.periodTransactionCount).toBe(2);
    expect(summary.body.kpis.previousPeriodTotalMinor).toBe(100000);
    expect(summary.body.kpis.periodDeltaMinor).toBe(34950);
    expect(summary.body.kpis.periodDeltaPercent).toBe(35);

    const catSum = summary.body.categoryBreakdown.reduce(
      (acc: number, c: { totalMinor: number }) => acc + c.totalMinor,
      0
    );
    expect(catSum).toBe(35050 + 99900);
    expect(summary.body.topMerchants[0].merchant).toBe('ACT Fibernet');

    const trends = await agent.get('/api/analytics/trends?preset=this_month&months=12');
    expect(trends.status).toBe(200);
    expect(trends.body.monthly).toHaveLength(12);
    const currentMonthPoint = trends.body.monthly.find(
      (m: { month: string }) => m.month === thisMonth
    );
    expect(currentMonthPoint.totalMinor).toBe(35050 + 99900);
  });
});
