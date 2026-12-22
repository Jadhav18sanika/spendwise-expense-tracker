import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { BadRequestError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

function getMonthBounds(monthStr) {
  const [year, month] = monthStr.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const prevStart = new Date(Date.UTC(year, month - 2, 1));
  const sixMonthsStart = new Date(Date.UTC(year, month - 6, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const recentMonths = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    recentMonths.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  return { start, end, prevStart, sixMonthsStart, daysInMonth, recentMonths };
}

router.get('/summary', async (req, res, next) => {
  try {
    const now = new Date();
    const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const month = req.query.month ? String(req.query.month) : defaultMonth;

    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new BadRequestError('month query param must be in YYYY-MM format');
    }

    const { start, end, prevStart, sixMonthsStart, daysInMonth, recentMonths } =
      getMonthBounds(month);
    const userId = req.user.id;

    const [
      byCategoryRaw,
      prevTotalRaw,
      dailyTrendRaw,
      topExpenses,
      monthlyBudgets,
      monthlySpentRaw,
    ] = await Promise.all([
      prisma.$queryRaw`
        SELECT
          COALESCE(c.name, 'Uncategorized') AS category,
          COALESCE(c.color, '#6b7280') AS color,
          COALESCE(SUM(e.amount), 0)::float AS total,
          COUNT(e.id)::int AS count
        FROM expenses e
        LEFT JOIN categories c ON e.category_id = c.id
        WHERE e.user_id = ${userId}
          AND e.expense_date >= ${start}
          AND e.expense_date < ${end}
        GROUP BY c.name, c.color
        ORDER BY total DESC
      `,
      prisma.$queryRaw`
        SELECT COALESCE(SUM(amount), 0)::float AS total
        FROM expenses
        WHERE user_id = ${userId}
          AND expense_date >= ${prevStart}
          AND expense_date < ${start}
      `,
      prisma.$queryRaw`
        SELECT
          TO_CHAR(expense_date, 'YYYY-MM-DD') AS date,
          COALESCE(SUM(amount), 0)::float AS total
        FROM expenses
        WHERE user_id = ${userId}
          AND expense_date >= ${start}
          AND expense_date < ${end}
        GROUP BY expense_date
        ORDER BY expense_date ASC
      `,
      prisma.expense.findMany({
        where: {
          userId,
          expenseDate: { gte: start, lt: end },
        },
        include: { category: { select: { id: true, name: true, color: true } } },
        orderBy: { amount: 'desc' },
        take: 5,
      }),
      prisma.monthlyBudget.findMany({
        where: {
          userId,
          month: { in: recentMonths },
        },
      }),
      prisma.$queryRaw`
        SELECT
          TO_CHAR(expense_date, 'YYYY-MM') AS month,
          COALESCE(SUM(amount), 0)::float AS total
        FROM expenses
        WHERE user_id = ${userId}
          AND expense_date >= ${sixMonthsStart}
          AND expense_date < ${end}
        GROUP BY TO_CHAR(expense_date, 'YYYY-MM')
        ORDER BY month ASC
      `,
    ]);

    const totalSpent = byCategoryRaw.reduce((sum, item) => sum + Number(item.total), 0);
    const lastMonthTotal = Number(prevTotalRaw[0]?.total ?? 0);

    const budgetByMonth = new Map(monthlyBudgets.map((b) => [b.month, Number(b.amount)]));
    const spentByMonth = new Map(monthlySpentRaw.map((r) => [r.month, Number(r.total)]));

    const totalBudget = budgetByMonth.has(month) ? budgetByMonth.get(month) : null;
    const dailyBudget =
      totalBudget !== null ? Number((totalBudget / daysInMonth).toFixed(2)) : null;

    const dailyTrend = dailyTrendRaw.map((d) => ({
      date: d.date,
      spent: Number(d.total),
      budget: dailyBudget ?? 0,
    }));

    const monthlyTrend = recentMonths.map((m) => ({
      month: m,
      spent: spentByMonth.get(m) ?? 0,
      budget: budgetByMonth.get(m) ?? 0,
    }));

    res.json({
      month,
      totalSpent,
      lastMonthTotal,
      totalBudget,
      dailyBudget,
      byCategory: byCategoryRaw,
      dailyTrend,
      monthlyTrend,
      topExpenses,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
