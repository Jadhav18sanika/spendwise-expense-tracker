import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client';

export default function InsightsPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  const [insights, setInsights] = useState([]);
  const [insightsCached, setInsightsCached] = useState(false);
  const [loadingInsights, setLoadingInsights] = useState(true);

  const [suggestions, setSuggestions] = useState(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [applyingCatId, setApplyingCatId] = useState(null);
  const [appliedMap, setAppliedMap] = useState({});

  const [error, setError] = useState('');

  const loadInsights = useCallback(
    async (refresh = false) => {
      setLoadingInsights(true);
      setError('');
      try {
        const data = await apiFetch(
          `/api/v1/ai/insights?month=${month}${refresh ? '&refresh=true' : ''}`
        );
        setInsights(data.insights || []);
        setInsightsCached(Boolean(data.cached));
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingInsights(false);
      }
    },
    [month]
  );

  const loadSuggestions = useCallback(
    async (refresh = false) => {
      setLoadingSuggestions(true);
      try {
        const data = await apiFetch(
          `/api/v1/ai/suggestions?month=${month}${refresh ? '&refresh=true' : ''}`
        );
        setSuggestions(data);
        setAppliedMap({});
      } catch (err) {
        setError((prev) => prev || err.message);
      } finally {
        setLoadingSuggestions(false);
      }
    },
    [month]
  );

  useEffect(() => {
    loadInsights(false);
    loadSuggestions(false);
  }, [loadInsights, loadSuggestions]);

  function handleRefreshAll() {
    loadInsights(true);
    loadSuggestions(true);
  }

  async function handleApplyBudget(alloc) {
    if (!alloc.categoryId) return;
    setApplyingCatId(alloc.categoryId);
    setError('');
    try {
      await apiFetch('/api/v1/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          categoryId: alloc.categoryId,
          month,
          amount: alloc.suggestedBudget,
        }),
      });
      setAppliedMap((prev) => ({ ...prev, [alloc.categoryId]: true }));
      setSuggestions((prev) =>
        prev
          ? {
              ...prev,
              allocations: prev.allocations.map((a) =>
                a.categoryId === alloc.categoryId
                  ? { ...a, currentBudget: alloc.suggestedBudget }
                  : a
              ),
            }
          : prev
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setApplyingCatId(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>AI Spending Insights</h1>
        <div className="actions-row">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button
            className="btn btn-secondary"
            onClick={handleRefreshAll}
            disabled={loadingInsights || loadingSuggestions}
          >
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '0.85rem' }}>Spending Observations</h2>
        {loadingInsights ? (
          <p style={{ color: 'var(--muted)' }}>Generating insights...</p>
        ) : insights.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No insights available for this month.</p>
        ) : (
          <>
            <ul
              style={{
                paddingLeft: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              {insights.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
            {insightsCached && (
              <p style={{ marginTop: '1rem', fontSize: '0.8rem', color: 'var(--muted)' }}>
                Loaded from database cache. Click Refresh to regenerate.
              </p>
            )}
          </>
        )}
      </div>

      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.1rem' }}>AI Suggestion</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>
              Recommended expense plan based on your Total Monthly Budget
            </p>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => loadSuggestions(true)}
            disabled={loadingSuggestions}
          >
            {loadingSuggestions ? 'Planning...' : 'Regenerate Plan'}
          </button>
        </div>

        {loadingSuggestions ? (
          <p style={{ color: 'var(--muted)' }}>Building personalized expense plan...</p>
        ) : (
          suggestions && (
            <>
              <div className="stats-grid" style={{ marginBottom: '1rem' }}>
                <div className="card" style={{ background: 'var(--bg)' }}>
                  <div className="stat-label">Total Budget</div>
                  <div className="stat-value" style={{ fontSize: '1.25rem' }}>
                    {suggestions.totalBudget !== null ? (
                      `INR ${suggestions.totalBudget.toFixed(2)}`
                    ) : (
                      <Link
                        to="/budgets"
                        style={{ fontSize: '0.95rem', color: 'var(--primary)', textDecoration: 'none' }}
                      >
                        Set Total Budget →
                      </Link>
                    )}
                  </div>
                </div>
                <div className="card" style={{ background: 'var(--bg)' }}>
                  <div className="stat-label">Spent So Far</div>
                  <div className="stat-value" style={{ fontSize: '1.25rem' }}>
                    INR {suggestions.totalSpent.toFixed(2)}
                  </div>
                </div>
                <div className="card" style={{ background: 'var(--bg)' }}>
                  <div className="stat-label">Remaining Budget</div>
                  <div
                    className="stat-value"
                    style={{
                      fontSize: '1.25rem',
                      color:
                        suggestions.remainingBudget !== null && suggestions.remainingBudget < 0
                          ? 'var(--danger)'
                          : 'var(--success)',
                    }}
                  >
                    {suggestions.remainingBudget !== null
                      ? `INR ${suggestions.remainingBudget.toFixed(2)}`
                      : '—'}
                  </div>
                </div>
                <div className="card" style={{ background: 'var(--bg)' }}>
                  <div className="stat-label">
                    Daily Safe Spend ({suggestions.daysRemaining}d left)
                  </div>
                  <div className="stat-value" style={{ fontSize: '1.25rem' }}>
                    {suggestions.dailySafeSpend !== null
                      ? `INR ${suggestions.dailySafeSpend.toFixed(2)}/day`
                      : '—'}
                  </div>
                </div>
              </div>

              {suggestions.summary && (
                <p
                  style={{
                    background: '#eef2ff',
                    border: '1px solid #c7d2fe',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    marginBottom: '1rem',
                    fontSize: '0.93rem',
                  }}
                >
                  {suggestions.summary}
                </p>
              )}

              {suggestions.allocations?.length > 0 && (
                <div className="table-wrapper" style={{ marginBottom: '1.25rem' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Spent</th>
                        <th>Current Budget</th>
                        <th>AI Suggested</th>
                        <th>Reason</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {suggestions.allocations.map((alloc) => (
                        <tr key={alloc.category}>
                          <td>
                            <span className="badge">
                              <span
                                className="badge-dot"
                                style={{ background: alloc.color || '#6366f1' }}
                              />
                              {alloc.category}
                            </span>
                          </td>
                          <td>INR {Number(alloc.currentSpent || 0).toFixed(2)}</td>
                          <td>
                            {alloc.currentBudget !== null && alloc.currentBudget !== undefined
                              ? `INR ${Number(alloc.currentBudget).toFixed(2)}`
                              : 'Unset'}
                          </td>
                          <td>
                            <strong>INR {Number(alloc.suggestedBudget).toFixed(2)}</strong>
                          </td>
                          <td style={{ fontSize: '0.86rem', color: 'var(--muted)' }}>
                            {alloc.reason}
                          </td>
                          <td>
                            {alloc.categoryId && (
                              <button
                                className="btn btn-primary btn-sm"
                                disabled={applyingCatId === alloc.categoryId}
                                onClick={() => handleApplyBudget(alloc)}
                              >
                                {appliedMap[alloc.categoryId]
                                  ? 'Applied'
                                  : applyingCatId === alloc.categoryId
                                  ? 'Applying...'
                                  : 'Apply'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {suggestions.tips?.length > 0 && (
                <div>
                  <h3 style={{ fontSize: '0.98rem', marginBottom: '0.5rem' }}>
                    Expense Management Tips
                  </h3>
                  <ul
                    style={{
                      paddingLeft: '1.25rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    {suggestions.tips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}
