import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { config } from '../config.js';
import { BadRequestError, UnauthorizedError } from '../utils/errors.js';

const router = Router();

function requireInternalKey(req, res, next) {
  const key = req.headers['x-internal-key'];
  if (!key || key !== config.INTERNAL_API_KEY) {
    return next(new UnauthorizedError('Invalid or missing X-Internal-Key'));
  }
  return next();
}

router.use(requireInternalKey);

function parseMonthBounds(monthStr) {
  if (!monthStr || !/^\d{4}-\d{2}$/.test(monthStr)) {
    throw new BadRequestError('month must be in YYYY-MM format');
  }
  const [year, month] = monthStr.split('-').map(Number);
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

async function getSpendingSummaryForMonth(userId, monthStr) {
  const { start, end } = parseMonthBounds(monthStr);
  const rows = await prisma.$queryRaw`
    SELECT
      COALESCE(c.name, 'Uncategorized') AS category,
      COALESCE(SUM(e.amount), 0)::float AS total,
      COUNT(e.id)::int AS count
    FROM expenses e
    LEFT JOIN categories c ON e.category_id = c.id
    WHERE e.user_id = ${userId}
      AND e.expense_date >= ${start}
      AND e.expense_date < ${end}
    GROUP BY c.name
    ORDER BY total DESC
  `;
  const totalSpent = rows.reduce((sum, r) => sum + Number(r.total), 0);
  return { month: monthStr, totalSpent, byCategory: rows };
}

router.get('/spending-by-category', async (req, res, next) => {
  try {
    const userId = String(req.query.userId || '');
    const month = String(req.query.month || '');
    if (!userId) throw new BadRequestError('userId is required');

    const summary = await getSpendingSummaryForMonth(userId, month);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

router.get('/top-expenses', async (req, res, next) => {
  try {
    const userId = String(req.query.userId || '');
    const month = String(req.query.month || '');
    const n = Math.min(20, Math.max(1, parseInt(String(req.query.n || '5'), 10) || 5));
    if (!userId) throw new BadRequestError('userId is required');

    const { start, end } = parseMonthBounds(month);
    const expenses = await prisma.expense.findMany({
      where: {
        userId,
        expenseDate: { gte: start, lt: end },
      },
      include: { category: { select: { name: true } } },
      orderBy: { amount: 'desc' },
      take: n,
    });

    res.json({
      month,
      expenses: expenses.map((e) => ({
        description: e.description,
        amount: Number(e.amount),
        currency: e.currency,
        date: e.expenseDate.toISOString().slice(0, 10),
        category: e.category?.name || 'Uncategorized',
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/compare-months', async (req, res, next) => {
  try {
    const userId = String(req.query.userId || '');
    const monthA = String(req.query.monthA || '');
    const monthB = String(req.query.monthB || '');
    if (!userId) throw new BadRequestError('userId is required');

    const [a, b] = await Promise.all([
      getSpendingSummaryForMonth(userId, monthA),
      getSpendingSummaryForMonth(userId, monthB),
    ]);

    res.json({
      monthA: a,
      monthB: b,
      difference: Number((b.totalSpent - a.totalSpent).toFixed(2)),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/budget-status', async (req, res, next) => {
  try {
    const userId = String(req.query.userId || '');
    const month = String(req.query.month || '');
    if (!userId) throw new BadRequestError('userId is required');

    const { start, end } = parseMonthBounds(month);

    const [budgets, monthlyBudget, spentRows, totalSpentRaw] = await Promise.all([
      prisma.budget.findMany({
        where: { userId, month },
        include: { category: { select: { id: true, name: true } } },
      }),
      prisma.monthlyBudget.findUnique({
        where: { userId_month: { userId, month } },
      }),
      prisma.$queryRaw`
        SELECT
          category_id AS "categoryId",
          COALESCE(SUM(amount), 0)::float AS spent
        FROM expenses
        WHERE user_id = ${userId}
          AND expense_date >= ${start}
          AND expense_date < ${end}
          AND category_id IS NOT NULL
        GROUP BY category_id
      `,
      prisma.$queryRaw`
        SELECT COALESCE(SUM(amount), 0)::float AS total
        FROM expenses
        WHERE user_id = ${userId}
          AND expense_date >= ${start}
          AND expense_date < ${end}
      `,
    ]);

    const spentMap = new Map(spentRows.map((r) => [r.categoryId, Number(r.spent)]));
    const status = budgets.map((b) => {
      const limit = Number(b.amount);
      const spent = spentMap.get(b.categoryId) || 0;
      const pct = limit > 0 ? Number(((spent / limit) * 100).toFixed(1)) : 0;
      return {
        category: b.category.name,
        budget: limit,
        spent,
        percentUsed: pct,
        status: pct >= 100 ? 'exceeded' : pct >= 80 ? 'warning' : 'ok',
      };
    });

    const totalSpent = Number(totalSpentRaw[0]?.total ?? 0);
    const totalLimit = monthlyBudget ? Number(monthlyBudget.amount) : null;

    res.json({
      month,
      totalBudget: totalLimit,
      totalSpent,
      budgets: status,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
