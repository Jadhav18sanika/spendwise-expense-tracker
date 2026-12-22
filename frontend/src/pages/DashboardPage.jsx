import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from 'recharts';
import { apiFetch } from '../api/client';

export default function DashboardPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiFetch(`/api/v1/dashboard/summary?month=${month}`)
      .then((data) => setSummary(data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [month]);

  const diff = summary ? summary.totalSpent - summary.lastMonthTotal : 0;
  const pctChange =
    summary && summary.lastMonthTotal > 0
      ? ((diff / summary.lastMonthTotal) * 100).toFixed(1)
      : null;

  return (
    <div>
      <div className="page-header">
        <h1>Dashboard</h1>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <p style={{ color: 'var(--muted)' }}>Loading summary...</p>
      ) : (
        summary && (
          <>
            <div className="stats-grid">
              <div className="card">
                <div className="stat-label">Total Spent ({summary.month})</div>
                <div className="stat-value">INR {summary.totalSpent.toFixed(2)}</div>
              </div>
              <div className="card">
                <div className="stat-label">Total Monthly Budget</div>
                <div className="stat-value">
                  {summary.totalBudget !== null ? (
                    `INR ${summary.totalBudget.toFixed(2)}`
                  ) : (
                    <Link
                      to="/budgets"
                      style={{ fontSize: '1rem', color: 'var(--primary)', textDecoration: 'none' }}
                    >
                      Set Total Budget →
                    </Link>
                  )}
                </div>
              </div>
              <div className="card">
                <div className="stat-label">Last Month</div>
                <div className="stat-value">INR {summary.lastMonthTotal.toFixed(2)}</div>
              </div>
              <div className="card">
                <div className="stat-label">Month-over-Month</div>
                <div
                  className="stat-value"
                  style={{ color: diff > 0 ? 'var(--danger)' : 'var(--success)' }}
                >
                  {diff >= 0 ? '+' : ''}
                  INR {diff.toFixed(2)}
                  {pctChange !== null ? ` (${pctChange}%)` : ''}
                </div>
              </div>
            </div>

            <div className="grid-2" style={{ marginBottom: '1.25rem' }}>
              <div className="card">
                <h2 style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>Spending by Category</h2>
                {summary.byCategory.length === 0 ? (
                  <p style={{ color: 'var(--muted)' }}>No expenses this month.</p>
                ) : (
                  <div style={{ width: '100%', height: 280 }}>
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={summary.byCategory}
                          dataKey="total"
                          nameKey="category"
                          cx="50%"
                          cy="50%"
                          outerRadius={95}
                          label={(entry) => `${entry.category}: ${entry.total}`}
                        >
                          {summary.byCategory.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color || '#6366f1'} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    marginBottom: '1rem',
                  }}
                >
                  <h2 style={{ fontSize: '1.05rem' }}>Daily Spending vs. Daily Budget</h2>
                  <small style={{ color: 'var(--muted)' }}>
                    {summary.dailyBudget !== null
                      ? `Daily allowance: INR ${summary.dailyBudget.toFixed(2)}/day`
                      : 'Set Total Budget on Budgets page'}
                  </small>
                </div>
                {summary.dailyTrend.length === 0 ? (
                  <p style={{ color: 'var(--muted)' }}>No expenses this month.</p>
                ) : (
                  <div style={{ width: '100%', height: 280 }}>
                    <ResponsiveContainer>
                      <BarChart data={summary.dailyTrend}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={(d) => d.slice(8)} />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Bar
                          dataKey="budget"
                          name="Daily Budget"
                          fill="#10b981"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={36}
                        />
                        <Bar
                          dataKey="spent"
                          name="Spent"
                          fill="#4f46e5"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={36}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            <div className="card" style={{ marginBottom: '1.25rem' }}>
              <h2 style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>
                Monthly Spending vs. Total Budget (Last 6 Months)
              </h2>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={summary.monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="budget"
                      name="Total Budget"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                    />
                    <Bar
                      dataKey="spent"
                      name="Spent"
                      fill="#4f46e5"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <h2 style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>Top 5 Expenses</h2>
              {summary.topExpenses.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No expenses recorded yet.</p>
              ) : (
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Description</th>
                        <th>Category</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.topExpenses.map((exp) => (
                        <tr key={exp.id}>
                          <td>{exp.expenseDate.slice(0, 10)}</td>
                          <td>{exp.description}</td>
                          <td>
                            <span className="badge">
                              <span
                                className="badge-dot"
                                style={{ background: exp.category?.color || '#6b7280' }}
                              />
                              {exp.category?.name || 'Uncategorized'}
                            </span>
                          </td>
                          <td>
                            <strong>
                              {exp.currency} {Number(exp.amount).toFixed(2)}
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
