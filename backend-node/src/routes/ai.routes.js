import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { callAiService } from '../services/aiClient.js';
import { BadRequestError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const categorizeSchema = z.object({
  description: z.string().trim().min(1, 'Description is required').max(255),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
});

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(2000),
  threadId: z.string().trim().min(1).optional(),
});

router.post('/categorize', async (req, res, next) => {
  try {
    const data = categorizeSchema.parse(req.body);
    const categories = await prisma.category.findMany({
      where: { userId: req.user.id },
      select: { id: true, name: true },
    });

    if (categories.length === 0) {
      return res.json({ category: 'Other', categoryId: null, confidence: 0 });
    }

    const aiResult = await callAiService('/categorize', {
      description: data.description,
      amount: data.amount,
      categories: categories.map((c) => c.name),
    });

    const matched = categories.find(
      (c) => c.name.toLowerCase() === aiResult.category.toLowerCase()
    );

    res.json({
      category: matched ? matched.name : aiResult.category,
      categoryId: matched ? matched.id : null,
      confidence: aiResult.confidence,
    });
  } catch (err) {
    next(err);
  }
});

function resolveMonthParam(rawMonth) {
  const now = new Date();
  const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const month = rawMonth ? String(rawMonth) : defaultMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    throw new BadRequestError('month query param must be in YYYY-MM format');
  }
  return month;
}

async function getMonthlyCategoryBreakdown(userId, month) {
  const [year, m] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, m - 1, 1));
  const end = new Date(Date.UTC(year, m, 1));
  const prevStart = new Date(Date.UTC(year, m - 2, 1));

  const [byCategoryRaw, prevTotalRaw, budgets] = await Promise.all([
    prisma.$queryRaw`
      SELECT
        COALESCE(c.name, 'Uncategorized') AS category,
        c.id AS category_id,
        COALESCE(SUM(e.amount), 0)::float AS total,
        COUNT(e.id)::int AS count
      FROM expenses e
      LEFT JOIN categories c ON e.category_id = c.id
      WHERE e.user_id = ${userId}
        AND e.expense_date >= ${start}
        AND e.expense_date < ${end}
      GROUP BY c.id, c.name
      ORDER BY total DESC
    `,
    prisma.$queryRaw`
      SELECT COALESCE(SUM(amount), 0)::float AS total
      FROM expenses
      WHERE user_id = ${userId}
        AND expense_date >= ${prevStart}
        AND expense_date < ${start}
    `,
    prisma.budget.findMany({
      where: { userId, month },
    }),
  ]);

  const budgetMap = new Map(budgets.map((b) => [b.categoryId, Number(b.amount)]));
  const byCategory = byCategoryRaw.map((row) => ({
    category: row.category,
    categoryId: row.category_id,
    total: Number(row.total),
    count: Number(row.count),
    budget: row.category_id && budgetMap.has(row.category_id) ? budgetMap.get(row.category_id) : null,
  }));

  const totalSpent = byCategory.reduce((acc, c) => acc + c.total, 0);
  const lastMonthTotal = Number(prevTotalRaw[0]?.total ?? 0);

  return { byCategory, totalSpent, lastMonthTotal };
}

router.get('/insights', async (req, res, next) => {
  try {
    const month = resolveMonthParam(req.query.month);
    const refresh = req.query.refresh === 'true';

    if (!refresh) {
      const cached = await prisma.insight.findUnique({
        where: { userId_month: { userId: req.user.id, month } },
      });
      if (cached) {
        return res.json({ month, insights: cached.content, cached: true });
      }
    }

    const { byCategory, totalSpent, lastMonthTotal } = await getMonthlyCategoryBreakdown(
      req.user.id,
      month
    );

    const aiResult = await callAiService('/insights', {
      month,
      total_spent: totalSpent,
      last_month_total: lastMonthTotal,
      by_category: byCategory.map(({ category, total, count, budget }) => ({
        category,
        total,
        count,
        budget,
      })),
    });

    await prisma.insight.upsert({
      where: { userId_month: { userId: req.user.id, month } },
      update: { content: aiResult.insights },
      create: {
        userId: req.user.id,
        month,
        content: aiResult.insights,
      },
    });

    res.json({ month, insights: aiResult.insights, cached: false });
  } catch (err) {
    next(err);
  }
});

router.get('/suggestions', async (req, res, next) => {
  try {
    const month = resolveMonthParam(req.query.month);
    const refresh = req.query.refresh === 'true';
    const cacheKey = `${month}:suggestions`;

    const [year, m] = month.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const now = new Date();
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const daysRemaining =
      month === currentMonth
        ? Math.max(1, daysInMonth - now.getUTCDate() + 1)
        : month > currentMonth
        ? daysInMonth
        : 0;

    const [monthlyBudgetRecord, categories, breakdown] = await Promise.all([
      prisma.monthlyBudget.findUnique({
        where: { userId_month: { userId: req.user.id, month } },
      }),
      prisma.category.findMany({
        where: { userId: req.user.id },
        orderBy: { name: 'asc' },
      }),
      getMonthlyCategoryBreakdown(req.user.id, month),
    ]);

    const totalBudget = monthlyBudgetRecord ? Number(monthlyBudgetRecord.amount) : null;
    const totalSpent = breakdown.totalSpent;
    const remainingBudget =
      totalBudget !== null ? Number((totalBudget - totalSpent).toFixed(2)) : null;
    const dailySafeSpend =
      remainingBudget !== null && daysRemaining > 0
        ? Number((Math.max(0, remainingBudget) / daysRemaining).toFixed(2))
        : null;

    let aiResult = null;
    let cached = false;

    if (!refresh && totalBudget && totalBudget > 0) {
      const existing = await prisma.insight.findUnique({
        where: { userId_month: { userId: req.user.id, month: cacheKey } },
      });
      if (existing) {
        aiResult = existing.content;
        cached = true;
      }
    }

    if (!aiResult) {
      aiResult = await callAiService('/suggestions', {
        month,
        total_budget: totalBudget,
        total_spent: totalSpent,
        remaining_budget: remainingBudget,
        days_remaining: daysRemaining,
        categories: categories.map((c) => c.name),
        by_category: breakdown.byCategory.map(({ category, total, count, budget }) => ({
          category,
          total,
          count,
          budget,
        })),
      });

      if (totalBudget && totalBudget > 0) {
        await prisma.insight.upsert({
          where: { userId_month: { userId: req.user.id, month: cacheKey } },
          update: { content: aiResult },
          create: {
            userId: req.user.id,
            month: cacheKey,
            content: aiResult,
          },
        });
      }
    }

    const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
    const spentByCatName = new Map(
      breakdown.byCategory.map((b) => [b.category.toLowerCase(), b])
    );

    const enrichedAllocations = (aiResult.allocations || []).map((alloc) => {
      const key = alloc.category.toLowerCase();
      const cat = catByName.get(key);
      const spentInfo = spentByCatName.get(key);
      return {
        category: cat ? cat.name : alloc.category,
        categoryId: cat ? cat.id : null,
        color: cat ? cat.color : '#6366f1',
        suggestedBudget: alloc.suggested_budget,
        currentSpent: spentInfo ? spentInfo.total : 0,
        currentBudget: spentInfo ? spentInfo.budget : null,
        reason: alloc.reason,
      };
    });

    res.json({
      month,
      totalBudget,
      totalSpent,
      remainingBudget,
      daysRemaining,
      dailySafeSpend,
      summary: aiResult.summary,
      allocations: enrichedAllocations,
      tips: aiResult.tips || [],
      cached,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/chat', async (req, res, next) => {
  try {
    const data = chatSchema.parse(req.body);
    const threadId = data.threadId || req.user.id;

    await prisma.chatMessage.create({
      data: {
        userId: req.user.id,
        threadId,
        role: 'user',
        content: data.message,
      },
    });

    const aiResult = await callAiService('/chat', {
      user_id: req.user.id,
      thread_id: threadId,
      message: data.message,
    });

    await prisma.chatMessage.create({
      data: {
        userId: req.user.id,
        threadId,
        role: 'assistant',
        content: aiResult.reply,
      },
    });

    res.json({
      reply: aiResult.reply,
      threadId: aiResult.thread_id,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/chat/history', async (req, res, next) => {
  try {
    const threadId = req.query.threadId ? String(req.query.threadId) : req.user.id;
    const messages = await prisma.chatMessage.findMany({
      where: { userId: req.user.id, threadId },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    res.json({ threadId, messages });
  } catch (err) {
    next(err);
  }
});

export default router;
