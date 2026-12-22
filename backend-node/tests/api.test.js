import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();

describe('SpendWise Node API', () => {
  const testEmail = `test_${Date.now()}@example.com`;
  let token = '';
  let categoryId = '';
  let expenseId = '';

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testEmail } });
    await prisma.$disconnect();
  });

  it('GET /health returns 200 ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'backend-node' });
  });

  it('POST /api/v1/auth/register creates user with default categories', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Test User', email: testEmail, password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe(testEmail);
    token = res.body.token;
  });

  it('GET /api/v1/categories returns default categories', async () => {
    const res = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const names = res.body.categories.map((c) => c.name);
    expect(names).toContain('Education');
    expect(names).toContain('Career');
    expect(res.body.categories.length).toBeGreaterThanOrEqual(10);
    categoryId = res.body.categories[0].id;
  });

  it('POST /api/v1/expenses creates an expense and rejects invalid input', async () => {
    const badRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: -10, expenseDate: '2026-12-13', description: '' });

    expect(badRes.status).toBe(422);

    const res = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        amount: 250.5,
        expenseDate: '2026-12-13',
        description: 'Lunch at cafe',
        categoryId,
        paymentMethod: 'upi',
      });

    expect(res.status).toBe(201);
    expect(Number(res.body.expense.amount)).toBe(250.5);
    expenseId = res.body.expense.id;
  });

  it('GET /api/v1/dashboard/summary returns SQL-computed totals', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard/summary?month=2026-12')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.totalSpent).toBe(250.5);
    expect(res.body.byCategory.length).toBe(1);
    expect(res.body.topExpenses.length).toBe(1);
  });

  it('PUT and GET /api/v1/budgets tracks budget progress and flags >= 80%', async () => {
    const putRes = await request(app)
      .put('/api/v1/budgets')
      .set('Authorization', `Bearer ${token}`)
      .send({ categoryId, month: '2026-12', amount: 300 });

    expect(putRes.status).toBe(200);

    const totalPutRes = await request(app)
      .put('/api/v1/budgets/total')
      .set('Authorization', `Bearer ${token}`)
      .send({ month: '2026-12', amount: 300 });

    expect(totalPutRes.status).toBe(200);

    const getRes = await request(app)
      .get('/api/v1/budgets?month=2026-12')
      .set('Authorization', `Bearer ${token}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.totalBudget.budget).toBe(300);
    expect(getRes.body.totalBudget.spent).toBe(250.5);
    expect(getRes.body.totalBudget.status).toBe('warning');
    const target = getRes.body.budgets.find((b) => b.categoryId === categoryId);
    expect(target.spent).toBe(250.5);
    expect(target.status).toBe('warning');
  });

  it('POST receipt and GET presigned receipt-url serves the uploaded file', async () => {
    const uploadRes = await request(app)
      .post(`/api/v1/expenses/${expenseId}/receipt`)
      .set('Authorization', `Bearer ${token}`)
      .attach('receipt', Buffer.from('%PDF-1.4 test receipt'), {
        filename: 'receipt.pdf',
        contentType: 'application/pdf',
      });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.expense.receiptKey).toBeTruthy();

    const urlRes = await request(app)
      .get(`/api/v1/expenses/${expenseId}/receipt-url`)
      .set('Authorization', `Bearer ${token}`);

    expect(urlRes.status).toBe(200);
    const parsedUrl = new URL(urlRes.body.url);
    const fileRes = await request(app).get(parsedUrl.pathname + parsedUrl.search);
    expect(fileRes.status).toBe(200);
  });

  it('DELETE /api/v1/expenses/:id deletes the expense', async () => {
    const res = await request(app)
      .delete(`/api/v1/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(204);
  });
});
