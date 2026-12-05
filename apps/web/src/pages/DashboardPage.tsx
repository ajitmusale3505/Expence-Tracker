import {
  formatDisplayDate,
  formatMinorCurrency,
  getTodayInTimeZone,
  minorToMajorNumber,
  type DashboardRangePreset,
} from '@tracker/shared';
import { ArrowRight, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MoneyText } from '../components/ui/MoneyText';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/States';
import { getLocalWorkbookState, type LocalWorkbookState } from '../excel/local-file-handle.service';
import { useAnalyticsSummaryQuery, useAnalyticsTrendsQuery } from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';

const PRESETS: Array<{ value: DashboardRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'custom', label: 'Custom' },
];

export function DashboardPage() {
  const { user, settings } = useAuth();
  const timezone = settings?.timezone ?? 'Asia/Kolkata';
  const dateFormat = settings?.dateFormat ?? 'DD/MM/YYYY';
  const today = getTodayInTimeZone(timezone);

  const [preset, setPreset] = useState<DashboardRangePreset>(
    settings?.defaultDashboardRange ?? 'this_month'
  );
  const [customFrom, setCustomFrom] = useState(today.slice(0, 8) + '01');
  const [customTo, setCustomTo] = useState(today);
  const [workbookState, setWorkbookState] = useState<LocalWorkbookState | null>(null);

  useEffect(() => {
    void getLocalWorkbookState().then(setWorkbookState);
  }, []);

  const summaryQuery = useAnalyticsSummaryQuery(preset, customFrom, customTo);
  const trendsQuery = useAnalyticsTrendsQuery(preset, 6, customFrom, customTo);

  const excelChip = (() => {
    if (!workbookState) return { label: 'Ready to export', cls: 'badge-neutral' };
    if (!workbookState.supported) return { label: 'Download-only', cls: 'badge-neutral' };
    if (workbookState.status === 'connected' && workbookState.lastActionType === 'local-write') {
      return { label: 'Local workbook updated', cls: 'badge-success' };
    }
    if (workbookState.status === 'permission-needed') {
      return { label: 'Excel reconnect needed', cls: 'badge-warning' };
    }
    return { label: 'Ready to export', cls: 'badge-info' };
  })();

  const data = summaryQuery.data;
  const dailyData = (trendsQuery.data?.daily ?? []).map((d) => ({
    date: d.date.slice(5),
    amount: minorToMajorNumber(d.totalMinor, data?.currency ?? 'INR'),
  }));

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
            Hello, {user?.displayName} — {formatDisplayDate(today, dateFormat)}
          </h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            How much did I spend, and where did it go?
          </p>
        </div>
        <div className="row-wrap">
          <Link to="/reports" className={`badge ${excelChip.cls}`}>
            {excelChip.label}
          </Link>
          <Link to="/expenses/new" className="btn btn-primary">
            <Plus size={16} />
            <span>Add Expense</span>
          </Link>
        </div>
      </div>

      {/* Period selector */}
      <div className="row-wrap">
        {PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            className={`btn ${preset === p.value ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '7px 14px' }}
            onClick={() => setPreset(p.value)}
          >
            {p.label}
          </button>
        ))}
        {preset === 'custom' && (
          <div className="row">
            <input
              type="date"
              className="input"
              aria-label="Custom start date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <span>to</span>
            <input
              type="date"
              className="input"
              aria-label="Custom end date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </div>
        )}
      </div>

      {summaryQuery.isLoading && <LoadingSkeleton rows={5} />}
      {summaryQuery.isError && (
        <ErrorState
          message={summaryQuery.error.message}
          onRetry={() => void summaryQuery.refetch()}
        />
      )}

      {data && (
        <>
          <div className="grid-4">
            <div className="card stack-xs">
              <span className="text-sm text-secondary">Spent Today</span>
              <strong style={{ fontSize: '1.5rem' }}>
                <MoneyText amountMinor={data.kpis.todayTotalMinor} currency={data.currency} />
              </strong>
            </div>

            <div className="card stack-xs">
              <span className="text-sm text-secondary">Spent This Month</span>
              <strong style={{ fontSize: '1.5rem' }}>
                <MoneyText amountMinor={data.kpis.monthTotalMinor} currency={data.currency} />
              </strong>
            </div>

            <div className="card stack-xs">
              <span className="text-sm text-secondary">
                Daily Avg ({data.period.elapsedDays} elapsed day
                {data.period.elapsedDays === 1 ? '' : 's'})
              </span>
              <strong style={{ fontSize: '1.5rem' }}>
                <MoneyText
                  amountMinor={data.kpis.averagePerElapsedDayMinor}
                  currency={data.currency}
                />
              </strong>
            </div>

            <div className="card stack-xs">
              <span className="text-sm text-secondary">Monthly Budget Remaining</span>
              {data.kpis.overallBudgetRemainingMinor !== null ? (
                <strong
                  style={{
                    fontSize: '1.5rem',
                    color:
                      data.kpis.overallBudgetRemainingMinor < 0
                        ? 'var(--status-danger)'
                        : 'var(--status-success)',
                  }}
                >
                  <MoneyText
                    amountMinor={data.kpis.overallBudgetRemainingMinor}
                    currency={data.currency}
                  />
                </strong>
              ) : (
                <Link to="/budgets" className="text-sm" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
                  Set monthly budget →
                </Link>
              )}
            </div>
          </div>

          {data.kpis.periodTransactionCount === 0 && data.recentExpenses.length === 0 ? (
            <EmptyState
              title="No expenses yet"
              description="Your PostgreSQL ledger is empty. Add your first expense to see live spending charts and breakdowns."
              action={
                <Link to="/expenses/new" className="btn btn-primary">
                  Add your first expense
                </Link>
              }
            />
          ) : (
            <>
              <div className="grid-2">
                <div className="card stack-md">
                  <div className="row-between">
                    <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Daily Spending Trend</h2>
                    <span className="text-xs text-muted">
                      {formatDisplayDate(data.period.from, dateFormat)} –{' '}
                      {formatDisplayDate(data.period.to, dateFormat)}
                    </span>
                  </div>
                  <div style={{ width: '100%', height: 240 }}>
                    <ResponsiveContainer>
                      <AreaChart data={dailyData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip
                          formatter={(val: number) =>
                            formatMinorCurrency(
                              Math.round(val * 100),
                              data.currency
                            )
                          }
                        />
                        <Area
                          type="monotone"
                          dataKey="amount"
                          stroke="#0d9488"
                          fill="rgba(13, 148, 136, 0.18)"
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="card stack-md">
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Category Breakdown</h2>
                  {data.categoryBreakdown.length === 0 ? (
                    <p className="text-sm text-secondary">No expenses in this period.</p>
                  ) : (
                    <div className="grid-2" style={{ alignItems: 'center' }}>
                      <div style={{ width: '100%', height: 210 }}>
                        <ResponsiveContainer>
                          <PieChart>
                            <Pie
                              data={data.categoryBreakdown}
                              dataKey="totalMinor"
                              nameKey="categoryName"
                              innerRadius={50}
                              outerRadius={82}
                              paddingAngle={2}
                            >
                              {data.categoryBreakdown.map((c) => (
                                <Cell key={c.categoryId} fill={c.colorToken} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(val: number) =>
                                formatMinorCurrency(val, data.currency)
                              }
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="stack-xs" aria-label="Category breakdown legend">
                        {data.categoryBreakdown.slice(0, 6).map((c) => (
                          <div key={c.categoryId} className="row-between text-sm">
                            <span className="row" style={{ gap: 8 }}>
                              <span
                                style={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: 99,
                                  background: c.colorToken,
                                  display: 'inline-block',
                                }}
                              />
                              <span>{c.categoryName}</span>
                            </span>
                            <span className="tabular text-secondary">
                              {c.sharePercent}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid-2">
                <div className="card stack-md">
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Payment Methods</h2>
                  {data.paymentMethodBreakdown.length === 0 ? (
                    <p className="text-sm text-secondary">No expenses in this period.</p>
                  ) : (
                    <div style={{ width: '100%', height: 220 }}>
                      <ResponsiveContainer>
                        <BarChart
                          data={data.paymentMethodBreakdown.map((p) => ({
                            method: p.paymentMethod,
                            amount: minorToMajorNumber(p.totalMinor, data.currency),
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                          <XAxis dataKey="method" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip
                            formatter={(val: number) =>
                              formatMinorCurrency(Math.round(val * 100), data.currency)
                            }
                          />
                          <Bar dataKey="amount" fill="#0d9488" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="card stack-md">
                  <div className="row-between">
                    <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Recent Transactions</h2>
                    <Link to="/transactions" className="row text-sm" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
                      <span>View all</span>
                      <ArrowRight size={14} />
                    </Link>
                  </div>
                  <div className="stack-sm">
                    {data.recentExpenses.map((exp) => (
                      <div
                        key={exp.id}
                        className="row-between"
                        style={{ paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}
                      >
                        <div className="stack-xs">
                          <strong className="text-sm">{exp.itemName}</strong>
                          <span className="text-xs text-muted">
                            {formatDisplayDate(exp.expenseDate, dateFormat)} · {exp.categoryName} ·{' '}
                            {exp.paymentMethod}
                          </span>
                        </div>
                        <strong className="text-sm">
                          <MoneyText amountMinor={exp.amountMinor} currency={exp.currency} />
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
