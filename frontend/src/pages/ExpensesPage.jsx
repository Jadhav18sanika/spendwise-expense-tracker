import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../api/client';

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

const emptyForm = {
  amount: '',
  expenseDate: todayISO(),
  description: '',
  categoryId: '',
  paymentMethod: 'upi',
  notes: '',
  aiSuggested: false,
};

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [categoryId, setCategoryId] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('expenseDate');
  const [order, setOrder] = useState('desc');
  const [page, setPage] = useState(1);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#6366f1');
  const [editingCatId, setEditingCatId] = useState(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingCatColor, setEditingCatColor] = useState('#6366f1');
  const [catError, setCatError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [aiSuggestionInfo, setAiSuggestionInfo] = useState(null);
  const [receiptFile, setReceiptFile] = useState(null);

  const loadCategories = useCallback(() => {
    apiFetch('/api/v1/categories')
      .then((d) => setCategories(d.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '10',
        sortBy,
        order,
      });
      if (month) params.set('month', month);
      if (categoryId) params.set('categoryId', categoryId);
      if (minAmount !== '') params.set('minAmount', minAmount);
      if (maxAmount !== '') params.set('maxAmount', maxAmount);
      if (search.trim()) params.set('search', search.trim());

      const data = await apiFetch(`/api/v1/expenses?${params.toString()}`);
      setExpenses(data.expenses);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [month, categoryId, minAmount, maxAmount, search, sortBy, order, page]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  function openAdd() {
    setEditingId(null);
    setForm({ ...emptyForm, categoryId: categories[0]?.id || '' });
    setAiSuggestionInfo(null);
    setReceiptFile(null);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(exp) {
    setEditingId(exp.id);
    setForm({
      amount: String(exp.amount),
      expenseDate: exp.expenseDate.slice(0, 10),
      description: exp.description,
      categoryId: exp.categoryId || '',
      paymentMethod: exp.paymentMethod,
      notes: exp.notes || '',
      aiSuggested: Boolean(exp.aiSuggested),
    });
    setAiSuggestionInfo(null);
    setReceiptFile(null);
    setFormError('');
    setModalOpen(true);
  }

  async function handleSuggestCategory() {
    if (!form.description.trim() || !form.amount) {
      setFormError('Enter description and amount first to get an AI suggestion');
      return;
    }
    setFormError('');
    setSuggesting(true);
    try {
      const res = await apiFetch('/api/v1/ai/categorize', {
        method: 'POST',
        body: JSON.stringify({
          description: form.description,
          amount: Number(form.amount),
        }),
      });
      setAiSuggestionInfo({
        category: res.category,
        confidence: typeof res.confidence === 'number' ? res.confidence : null,
      });
      if (res.categoryId) {
        setForm((prev) => ({ ...prev, categoryId: res.categoryId, aiSuggested: true }));
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        description: form.description,
        categoryId: form.categoryId || null,
        paymentMethod: form.paymentMethod,
        notes: form.notes || null,
        aiSuggested: Boolean(form.aiSuggested),
      };

      let savedExpenseId = editingId;
      if (editingId) {
        await apiFetch(`/api/v1/expenses/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiFetch('/api/v1/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedExpenseId = created.expense.id;
      }

      if (receiptFile && savedExpenseId) {
        const fd = new FormData();
        fd.append('receipt', receiptFile);
        await apiFetch(`/api/v1/expenses/${savedExpenseId}/receipt`, {
          method: 'POST',
          body: fd,
        });
      }

      setModalOpen(false);
      loadExpenses();
    } catch (err) {
      setFormError(err.details?.[0]?.message || err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleViewReceipt(id) {
    try {
      const data = await apiFetch(`/api/v1/expenses/${id}/receipt-url`);
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setCatError('');
    try {
      await apiFetch('/api/v1/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim(), color: newCatColor }),
      });
      setNewCatName('');
      loadCategories();
    } catch (err) {
      setCatError(err.message);
    }
  }

  function startEditCategory(cat) {
    setEditingCatId(cat.id);
    setEditingCatName(cat.name);
    setEditingCatColor(cat.color);
    setCatError('');
  }

  async function handleRenameCategory(e) {
    e.preventDefault();
    if (!editingCatId || !editingCatName.trim()) return;
    setCatError('');
    try {
      await apiFetch(`/api/v1/categories/${editingCatId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editingCatName.trim(), color: editingCatColor }),
      });
      setEditingCatId(null);
      loadCategories();
      loadExpenses();
    } catch (err) {
      setCatError(err.message);
    }
  }

  async function handleDeleteCategory(id) {
    if (!window.confirm('Delete this category? Existing expenses will become Uncategorized.')) return;
    setCatError('');
    try {
      await apiFetch(`/api/v1/categories/${id}`, { method: 'DELETE' });
      loadCategories();
      loadExpenses();
    } catch (err) {
      setCatError(err.message);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this expense?')) return;
    try {
      await apiFetch(`/api/v1/expenses/${id}`, { method: 'DELETE' });
      loadExpenses();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Expenses</h1>
        <div className="actions-row">
          <button
            className="btn btn-secondary"
            onClick={() => {
              setCatError('');
              setCatModalOpen(true);
            }}
          >
            Manage Categories
          </button>
          <button className="btn btn-primary" onClick={openAdd}>
            + Add Expense
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div className="filters-bar">
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          />
          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Search description..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <input
            type="number"
            min="0"
            step="1"
            placeholder="Min amount"
            value={minAmount}
            onChange={(e) => {
              setMinAmount(e.target.value);
              setPage(1);
            }}
          />
          <input
            type="number"
            min="0"
            step="1"
            placeholder="Max amount"
            value={maxAmount}
            onChange={(e) => {
              setMaxAmount(e.target.value);
              setPage(1);
            }}
          />
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="expenseDate">Sort by Date</option>
            <option value="amount">Sort by Amount</option>
          </select>
          <select value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="card">
        {loading ? (
          <p style={{ color: 'var(--muted)' }}>Loading expenses...</p>
        ) : expenses.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>No expenses found for these filters.</p>
        ) : (
          <>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Description</th>
                    <th>Category</th>
                    <th>Method</th>
                    <th>Amount</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td>{exp.expenseDate.slice(0, 10)}</td>
                      <td>
                        <div>{exp.description}</div>
                        {exp.notes && <small style={{ color: 'var(--muted)' }}>{exp.notes}</small>}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span className="badge">
                            <span
                              className="badge-dot"
                              style={{ background: exp.category?.color || '#6b7280' }}
                            />
                            {exp.category?.name || 'Uncategorized'}
                          </span>
                          {exp.aiSuggested && (
                            <span
                              className="badge"
                              style={{ background: '#eef2ff', color: 'var(--primary)', fontSize: '0.7rem' }}
                              title="Category suggested by AI"
                            >
                              AI
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ textTransform: 'uppercase' }}>{exp.paymentMethod}</td>
                      <td>
                        <strong>
                          {exp.currency} {Number(exp.amount).toFixed(2)}
                        </strong>
                      </td>
                      <td>
                        <div className="actions-row">
                          {exp.receiptKey && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleViewReceipt(exp.id)}
                            >
                              Receipt
                            </button>
                          )}
                          <button className="btn btn-secondary btn-sm" onClick={() => openEdit(exp)}>
                            Edit
                          </button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDelete(exp.id)}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <span>
                Page {pagination.page} of {Math.max(1, pagination.totalPages)} ({pagination.total} total)
              </span>
              <div className="actions-row">
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h2>{editingId ? 'Edit Expense' : 'Add Expense'}</h2>
              <button className="btn btn-secondary btn-sm" onClick={() => setModalOpen(false)}>
                Close
              </button>
            </div>
            {formError && <div className="error-banner">{formError}</div>}
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label>Description</label>
                <input
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="e.g. Uber to airport"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Amount (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Date</label>
                  <input
                    type="date"
                    required
                    value={form.expenseDate}
                    onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Category</label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <select
                      style={{ flex: 1 }}
                      value={form.categoryId}
                      onChange={(e) => {
                        setAiSuggestionInfo(null);
                        setForm({ ...form, categoryId: e.target.value, aiSuggested: false });
                      }}
                    >
                      <option value="">Uncategorized</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleSuggestCategory}
                      disabled={suggesting}
                      title="AI Suggest Category"
                    >
                      {suggesting ? '...' : 'AI'}
                    </button>
                  </div>
                  {aiSuggestionInfo && (
                    <small style={{ color: 'var(--primary)', fontSize: '0.78rem' }}>
                      AI suggested <strong>{aiSuggestionInfo.category}</strong>
                      {aiSuggestionInfo.confidence !== null
                        ? ` (${Math.round(aiSuggestionInfo.confidence * 100)}% confidence)`
                        : ''}
                    </small>
                  )}
                </div>
                <div className="form-group">
                  <label>Payment Method</label>
                  <select
                    value={form.paymentMethod}
                    onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                  >
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Receipt (optional: JPG, PNG, WEBP, PDF up to 5 MB)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                />
              </div>
              <div className="actions-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {catModalOpen && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h2>Manage Categories</h2>
              <button className="btn btn-secondary btn-sm" onClick={() => setCatModalOpen(false)}>
                Close
              </button>
            </div>
            {catError && <div className="error-banner">{catError}</div>}
            <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
              <input
                style={{ flex: 1 }}
                placeholder="New category name (e.g. Subscriptions)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                required
              />
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                style={{ width: '48px', padding: '0.2rem' }}
                title="Pick color"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Add
              </button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.5rem 0.75rem',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                  }}
                >
                  {editingCatId === cat.id ? (
                    <form
                      onSubmit={handleRenameCategory}
                      style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1 }}
                    >
                      <input
                        style={{ flex: 1 }}
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        required
                      />
                      <input
                        type="color"
                        value={editingCatColor}
                        onChange={(e) => setEditingCatColor(e.target.value)}
                        style={{ width: '42px', padding: '0.15rem' }}
                        title="Pick color"
                      />
                      <button type="submit" className="btn btn-primary btn-sm">
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditingCatId(null)}
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className="badge-dot" style={{ background: cat.color }} />
                        {cat.name}
                      </span>
                      <div className="actions-row">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => startEditCategory(cat)}
                        >
                          Rename
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteCategory(cat.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
