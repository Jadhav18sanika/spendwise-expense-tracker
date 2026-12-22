import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../api/client';

export default function BudgetsPage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [totalBudget, setTotalBudget] = useState(null);
  const [totalDraft, setTotalDraft] = useState('');
  const [savingTotal, setSavingTotal] = useState(false);

  const [budgets, setBudgets] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');

  const loadBudgets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/api/v1/budgets?month=${month}`);
      setTotalBudget(data.totalBudget || null);
      setTotalDraft(
        data.totalBudget?.budget !== null && data.totalBudget?.budget !== undefined
          ? String(data.totalBudget.budget)
          : ''
      );
      setBudgets(data.budgets || []);
      const initDrafts = {};
      for (const b of data.budgets || []) {
        initDrafts[b.categoryId] = b.budget !== null ? String(b.budget) : '';
      }
      setDrafts(initDrafts);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadBudgets();
  }, [loadBudgets]);

  async function handleSaveTotal() {
    if (totalDraft === '' || Number(totalDraft) < 0) {
      setError('Enter a valid non-negative total budget amount');
      return;
    }
    setError('');
    setSavingTotal(true);
    try {
      await apiFetch('/api/v1/budgets/total', {
        method: 'PUT',
        body: JSON.stringify({
          month,
          amount: Number(totalDraft),
        }),
      });
      await loadBudgets();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingTotal(false);
    }
  }

  async function handleSave(categoryId) {
    const raw = drafts[categoryId];
    if (raw === '' || Number(raw) < 0) {
      setError('Enter a valid non-negative budget amount');
      return;
    }
    setError('');
    setSavingId(categoryId);
    try {
      await apiFetch('/api/v1/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          categoryId,
          month,
          amount: Number(raw),
        }),
      });
      await loadBudgets();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  function renderStatusBadge(item) {
    if (item.status === 'warning') {
      return (
        <span className="badge" style={{ background: '#fef3c7', color: '#b45309' }}>
          Over 80% ({item.percentUsed}%)
        </span>
      );
    }
    if (item.status === 'exceeded') {
      return (
        <span className="badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>
          Exceeded ({item.percentUsed}%)
        </span>
      );
    }
    return null;
  }

  function getBarColor(status) {
    if (status === 'exceeded') return '#dc2626';
    if (status === 'warning') return '#f59e0b';
    return '#16a34a';
  }

  return (
    <div>
      <div className="page-header">
        <h1>Monthly Budgets</h1>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="card">
          <p style={{ color: 'var(--muted)' }}>Loading budgets...</p>
        </div>
      ) : (
        <>
          {totalBudget && (
            <div className="card" style={{ marginBottom: '1.25rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '1rem',
                  marginBottom: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: '1.1rem' }}>Total Monthly Budget ({month})</h2>
                    {renderStatusBadge(totalBudget)}
                  </div>
                  <p style={{ fontSize: '0.88rem', color: 'var(--muted)', marginTop: '0.2rem' }}>
                    Total Spent: <strong>INR {totalBudget.spent.toFixed(2)}</strong>
                    {' · '}
                    Sum of Category Budgets: INR {totalBudget.allocatedCategorySum.toFixed(2)}
                  </p>
                </div>

                <div className="actions-row">
                  <input
                    type="number"
                    min="0"
                    step="500"
                    placeholder="Set total budget"
                    style={{ width: '160px' }}
                    value={totalDraft}
                    onChange={(e) => setTotalDraft(e.target.value)}
                  />
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={savingTotal}
                    onClick={handleSaveTotal}
                  >
                    {savingTotal ? 'Saving...' : 'Save Total'}
                  </button>
                </div>
              </div>

              {totalBudget.budget !== null && (
                <div
                  style={{
                    height: '10px',
                    width: '100%',
                    background: 'var(--bg)',
                    borderRadius: '999px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, totalBudget.percentUsed || 0)}%`,
                      background: getBarColor(totalBudget.status),
                      transition: 'width 0.2s ease',
                    }}
                  />
                </div>
              )}
            </div>
          )}

          <div className="card">
            <h2 style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>Category Budgets</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {budgets.map((item) => (
                <div
                  key={item.categoryId}
                  style={{
                    borderBottom: '1px solid var(--border)',
                    paddingBottom: '1rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      marginBottom: item.budget !== null ? '0.5rem' : 0,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="badge-dot" style={{ background: item.color }} />
                      <strong>{item.categoryName}</strong>
                      {renderStatusBadge(item)}
                    </div>

                    <div className="actions-row">
                      <span style={{ fontSize: '0.88rem', color: 'var(--muted)', minWidth: '140px', textAlign: 'right' }}>
                        Spent: INR {item.spent.toFixed(2)}
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="Set budget"
                        style={{ width: '130px' }}
                        value={drafts[item.categoryId] ?? ''}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [item.categoryId]: e.target.value }))
                        }
                      />
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={savingId === item.categoryId}
                        onClick={() => handleSave(item.categoryId)}
                      >
                        {savingId === item.categoryId ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>

                  {item.budget !== null && (
                    <div
                      style={{
                        height: '8px',
                        width: '100%',
                        background: 'var(--bg)',
                        borderRadius: '999px',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, item.percentUsed || 0)}%`,
                          background: getBarColor(item.status),
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
