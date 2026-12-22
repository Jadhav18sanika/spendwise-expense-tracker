import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { BadRequestError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const upsertBudgetSchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId'),
  month: z.string().regex(/^\d{4}-\d{2}$/, 'month must be in YYYY-MM format').optional(),
  amount: z.coerce.number().min(0, 'Budget amount must be >= 0'),
});

const upsertTotalBudgetSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'month must be in YYYY-MM format').optional(),
  amount: z.coerce.number().min(0, 'Total budget amount must be >= 0'),
});

function resolveMonth(raw) {
  if (raw) {
    const m = String(raw);
    if (!/^\d{4}-\d{2}$/.test(m)) {
      throw new BadRequestError('month must be in YYYY-MM format');
    }
    return m;
  }
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getBudgetStatus(spent, budget) {
  if (budget === null) {
    return { percentUsed: 0, status: 'unset' };
  }
  const percentUsed = budget > 0 ? Number(((spent / budget) * 100).toFixed(1)) : 0;
  const status = percentUsed >= 100 ? 'exceeded' : percentUsed >= 80 ? 'warning' : 'ok';
  return { percentUsed, status };
}

router.get('/', async (req, res, next) => {
  try {
    const month = resolveMonth(req.query.month);
    const [year, m] = month.split('-').map(Number);
    const start = new Date(Date.UTC(year, m - 1, 1));
    const end = new Date(Date.UTC(year, m, 1));

    const [categories, budgets, monthlyBudgetRecord, spentRows, totalSpentRaw] = await Promise.all([
      prisma.category.findMany({
        where: { userId: req.user.id },
        orderBy: { name: 'asc' },
      }),
      prisma.budget.findMany({
        where: { userId: req.user.id, month },
      }),
      prisma.monthlyBudget.findUnique({
        where: { userId_month: { userId: req.user.id, month } },
      }),
      prisma.$queryRaw`
        SELECT
          category_id AS "categoryId",
          COALESCE(SUM(amount), 0)::float AS spent
        FROM expenses
        WHERE user_id = ${req.user.id}
          AND expense_date >= ${start}
          AND expense_date < ${end}
          AND category_id IS NOT NULL
        GROUP BY category_id
      `,
      prisma.$queryRaw`
        SELECT COALESCE(SUM(amount), 0)::float AS total
        FROM expenses
        WHERE user_id = ${req.user.id}
          AND expense_date >= ${start}
          AND expense_date < ${end}
      `,
    ]);

    const budgetMap = new Map(budgets.map((b) => [b.categoryId, Number(b.amount)]));
    const spentMap = new Map(spentRows.map((r) => [r.categoryId, Number(r.spent)]));

    const items = categories.map((cat) => {
      const budget = budgetMap.has(cat.id) ? budgetMap.get(cat.id) : null;
      const spent = spentMap.get(cat.id) || 0;
      const { percentUsed, status } = getBudgetStatus(spent, budget);

      return {
        categoryId: cat.id,
        categoryName: cat.name,
        color: cat.color,
        month,
        budget,
        spent,
        percentUsed,
        status,
      };
    });

    const totalSpent = Number(totalSpentRaw[0]?.total ?? 0);
    const totalBudgetAmount = monthlyBudgetRecord ? Number(monthlyBudgetRecord.amount) : null;
    const allocatedSum = items.reduce((sum, item) => sum + (item.budget ?? 0), 0);
    const totalStatus = getBudgetStatus(totalSpent, totalBudgetAmount);

    res.json({
      month,
      totalBudget: {
        month,
        budget: totalBudgetAmount,
        spent: totalSpent,
        allocatedCategorySum: allocatedSum,
        percentUsed: totalStatus.percentUsed,
        status: totalStatus.status,
      },
      budgets: items,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/total', async (req, res, next) => {
  try {
    const data = upsertTotalBudgetSchema.parse(req.body);
    const month = resolveMonth(data.month || req.query.month);

    const totalBudget = await prisma.monthlyBudget.upsert({
      where: {
        userId_month: {
          userId: req.user.id,
          month,
        },
      },
      update: { amount: data.amount },
      create: {
        userId: req.user.id,
        month,
        amount: data.amount,
      },
    });

    res.json({ totalBudget });
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const data = upsertBudgetSchema.parse(req.body);
    const month = resolveMonth(data.month || req.query.month);

    const category = await prisma.category.findFirst({
      where: { id: data.categoryId, userId: req.user.id },
    });
    if (!category) {
      throw new BadRequestError('Invalid categoryId');
    }

    const budget = await prisma.budget.upsert({
      where: {
        userId_categoryId_month: {
          userId: req.user.id,
          categoryId: data.categoryId,
          month,
        },
      },
      update: { amount: data.amount },
      create: {
        userId: req.user.id,
        categoryId: data.categoryId,
        month,
        amount: data.amount,
      },
    });

    res.json({ budget });
  } catch (err) {
    next(err);
  }
});

export default router;
