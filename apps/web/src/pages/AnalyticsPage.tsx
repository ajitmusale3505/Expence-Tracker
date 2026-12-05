import {
  formatDisplayDate,
  formatMinorCurrency,
  getTodayInTimeZone,
  minorToMajorNumber,
  type DashboardRangePreset,
} from '@tracker/shared';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MoneyText } from '../components/ui/MoneyText';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/States';
import { useAnalyticsSummaryQuery, useAnalyticsTrendsQuery } from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';

export function AnalyticsPage() {
  const { settings } = useAuth();
  const timezone = settings?.timezone ?? 'Asia/Kolkata';
  const dateFormat = settings?.dateFormat ?? 'DD/MM/YYYY';
  const today = getTodayInTimeZone(timezone);

  const [preset, setPreset] = useState<DashboardRangePreset>('this_month');
  const [months, setMonths] = useState<6 | 12>(6);
  const [customFrom, setCustomFrom] = useState(today.slice(0, 8) + '01');
  const [customTo, setCustomTo] = useState(today);

  const summaryQuery = useAnalyticsSummaryQuery(preset, customFrom, customTo);
  const trendsQuery = useAnalyticsTrendsQuery(preset, months, customFrom, customTo);

  const summary = summaryQuery.data;
  const trends = trendsQuery.data;

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Analytics</h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            Real spending totals, period comparisons, and category distributions from PostgreSQL.
          </p>
        </div>

        <div className="row-wrap">
          <select
            aria-label="Analytics period"
            className="select"
            style={{ width: 'auto' }}
            value={preset}
            onChange={(e) => setPreset(e.target.value as DashboardRangePreset)}
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="this_month">This month</option>
            <option value="last_month">Last month</option>
            <option value="custom">Custom range</option>
          </select>
          <select
            aria-label="Monthly trend window"
            className="select"
            style={{ width: 'auto' }}
            value={months}
            onChange={(e) => setMonths(Number(e.target.value) as 6 | 12)}
          >
            <option value={6}>Last 6 months</option>
            <option value={12}>Last 12 months</option>
          </select>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="row">
          <input
            type="date"
            className="input"
            style={{ width: 'auto' }}
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
          />
          <span>to</span>
          <input
            type="date"
            className="input"
            style={{ width: 'auto' }}
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
          />
        </div>
      )}

      {(summaryQuery.isLoading || trendsQuery.isLoading) && <LoadingSkeleton rows={6} />}
      {summaryQuery.isError && (
        <ErrorState
          message={summaryQuery.error.message}
          onRetry={() => void summaryQuery.refetch()}
        />
      )}

      {summary && trends && (
        <>
          <div className="grid-4">
            <div className="card stack-xs">
              <span className="text-sm text-secondary">Period Total</span>
              <strong style={{ fontSize: '1.4rem' }}>
                <MoneyText amountMinor={summary.kpis.periodTotalMinor} currency={summary.currency} />
              </strong>
              <span className="text-xs text-muted">
                {summary.kpis.periodDeltaPercent === null
                  ? 'No prior baseline for % comparison'
                  : `${summary.kpis.periodDeltaPercent >= 0 ? '+' : ''}${summary.kpis.periodDeltaPercent}% vs previous period`}
              </span>
            </div>

            <div className="card stack-xs">
              <span className="text-sm text-secondary">Avg / Elapsed Calendar Day</span>
              <strong style={{ fontSize: '1.4rem' }}>
                <MoneyText
                  amountMinor={summary.kpis.averagePerElapsedDayMinor}
                  currency={summary.currency}
                />
              </strong>
              <span className="text-xs text-muted">
                Across {summary.period.elapsedDays} elapsed day(s)
              </span>
            </div>

            <div className="card stack-xs">
              <span className="text-sm text-secondary">Avg / Active Spend Day</span>
              <strong style={{ fontSize: '1.4rem' }}>
                <MoneyText
                  amountMinor={summary.kpis.averagePerActiveDayMinor}
                  currency={summary.currency}
                />
              </strong>
              <span className="text-xs text-muted">
                Across {summary.kpis.activeDaysCount} day(s) with expenses
              </span>
            </div>

            <div className="card stack-xs">
              <span className="text-sm text-secondary">Highest Spending Day</span>
              {summary.kpis.highestSpendingDay ? (
                <>
                  <strong style={{ fontSize: '1.4rem' }}>
                    <MoneyText
                      amountMinor={summary.kpis.highestSpendingDay.totalMinor}
                      currency={summary.currency}
                    />
                  </strong>
                  <span className="text-xs text-muted">
                    {formatDisplayDate(summary.kpis.highestSpendingDay.date, dateFormat)}
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted">No spend yet</span>
              )}
            </div>
          </div>

          <div className="card stack-md">
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Monthly Spending Trend (Last {months} Months)
            </h2>
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <BarChart
                  data={trends.monthly.map((m) => ({
                    month: m.month,
                    total: minorToMajorNumber(m.totalMinor, trends.currency),
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip
                    formatter={(val: number) =>
                      formatMinorCurrency(Math.round(val * 100), trends.currency)
                    }
                  />
                  <Bar dataKey="total" fill="#0d9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {summary.categoryBreakdown.length === 0 ? (
            <EmptyState
              title="Insufficient history in selected range"
              description="Record expenses in this date range to view category shares, payment distribution, and top merchants."
            />
          ) : (
            <div className="grid-2">
              <div className="card stack-md">
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Category Totals & Share</h2>
                <div className="stack-sm">
                  {summary.categoryBreakdown.map((c) => (
                    <div key={c.categoryId} className="row-between text-sm">
                      <span className="row">
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 99,
                            background: c.colorToken,
                          }}
                        />
                        <span>{c.categoryName}</span>
                        <span className="text-xs text-muted">({c.transactionCount})</span>
                      </span>
                      <span className="tabular">
                        <strong>
                          <MoneyText amountMinor={c.totalMinor} currency={summary.currency} />
                        </strong>{' '}
                        <span className="text-muted">({c.sharePercent}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card stack-md">
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Top Merchants</h2>
                {summary.topMerchants.length === 0 ? (
                  <p className="text-sm text-secondary">
                    No merchant names recorded in this period.
                  </p>
                ) : (
                  <div className="stack-sm">
                    {summary.topMerchants.map((m) => (
                      <div key={m.merchant} className="row-between text-sm">
                        <span>
                          {m.merchant}{' '}
                          <span className="text-xs text-muted">({m.transactionCount})</span>
                        </span>
                        <strong>
                          <MoneyText amountMinor={m.totalMinor} currency={summary.currency} />
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
