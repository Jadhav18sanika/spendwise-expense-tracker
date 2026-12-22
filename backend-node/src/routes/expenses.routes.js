import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import {
  saveReceipt,
  deleteReceipt,
  resolveReceiptPath,
  createPresignedReceiptUrl,
  verifyReceiptSignature,
} from '../services/storage.js';

const router = Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new BadRequestError('Only JPEG, PNG, WEBP images and PDFs are allowed'));
    }
    return cb(null, true);
  },
});

// Publicly reachable only with a short-lived signed ?sig= token (mirrors S3 presigned URL)
router.get('/:id/receipt-file', async (req, res, next) => {
  try {
    const sig = String(req.query.sig || '');
    if (!sig) {
      throw new BadRequestError('Missing signature');
    }
    const receiptKey = verifyReceiptSignature(sig, req.params.id);
    const fullPath = resolveReceiptPath(receiptKey);
    res.sendFile(fullPath, (err) => {
      if (err) {
        next(new NotFoundError('Receipt file not found'));
      }
    });
  } catch (err) {
    next(err);
  }
});

router.use(requireAuth);

const createExpenseSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  currency: z.string().trim().length(3).default('INR'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  description: z.string().trim().min(1, 'Description is required').max(255),
  categoryId: z.string().uuid().optional().nullable(),
  paymentMethod: z.enum(['cash', 'card', 'upi']).default('upi'),
  notes: z.string().max(1000).optional().nullable(),
  aiSuggested: z.boolean().optional(),
});

const updateExpenseSchema = createExpenseSchema.partial();

router.get('/', async (req, res, next) => {
  try {
    const {
      month,
      categoryId,
      minAmount,
      maxAmount,
      search,
      sortBy = 'expenseDate',
      order = 'desc',
      page = '1',
      limit = '20',
    } = req.query;

    const where = { userId: req.user.id };

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const [year, m] = month.split('-').map(Number);
      const start = new Date(Date.UTC(year, m - 1, 1));
      const end = new Date(Date.UTC(year, m, 1));
      where.expenseDate = { gte: start, lt: end };
    }

    if (categoryId) {
      where.categoryId = String(categoryId);
    }

    if (minAmount || maxAmount) {
      where.amount = {};
      if (minAmount) where.amount.gte = Number(minAmount);
      if (maxAmount) where.amount.lte = Number(maxAmount);
    }

    if (search) {
      where.description = { contains: String(search), mode: 'insensitive' };
    }

    const allowedSort = ['expenseDate', 'amount', 'createdAt'];
    const sortField = allowedSort.includes(sortBy) ? sortBy : 'expenseDate';
    const sortOrder = order === 'asc' ? 'asc' : 'desc';

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [expenses, total] = await Promise.all([
      prisma.expense.findMany({
        where,
        include: { category: { select: { id: true, name: true, color: true } } },
        orderBy: { [sortField]: sortOrder },
        skip,
        take: limitNum,
      }),
      prisma.expense.count({ where }),
    ]);

    res.json({
      expenses,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = createExpenseSchema.parse(req.body);

    if (data.categoryId) {
      const cat = await prisma.category.findFirst({
        where: { id: data.categoryId, userId: req.user.id },
      });
      if (!cat) {
        throw new BadRequestError('Invalid categoryId');
      }
    }

    const expense = await prisma.expense.create({
      data: {
        userId: req.user.id,
        categoryId: data.categoryId ?? null,
        amount: data.amount,
        currency: data.currency.toUpperCase(),
        expenseDate: new Date(`${data.expenseDate}T00:00:00.000Z`),
        description: data.description,
        paymentMethod: data.paymentMethod,
        notes: data.notes ?? null,
        aiSuggested: data.aiSuggested ?? false,
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    res.status(201).json({ expense });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const expense = await prisma.expense.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
    if (!expense) {
      throw new NotFoundError('Expense not found');
    }
    res.json({ expense });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = updateExpenseSchema.parse(req.body);

    const existing = await prisma.expense.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    if (data.categoryId) {
      const cat = await prisma.category.findFirst({
        where: { id: data.categoryId, userId: req.user.id },
      });
      if (!cat) {
        throw new BadRequestError('Invalid categoryId');
      }
    }

    const updateData = { ...data };
    if (data.expenseDate) {
      updateData.expenseDate = new Date(`${data.expenseDate}T00:00:00.000Z`);
    }
    if (data.currency) {
      updateData.currency = data.currency.toUpperCase();
    }

    const expense = await prisma.expense.update({
      where: { id: existing.id },
      data: updateData,
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    res.json({ expense });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/receipt', upload.single('receipt'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new BadRequestError('Receipt file is required (field name: receipt)');
    }

    const existing = await prisma.expense.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    if (existing.receiptKey) {
      await deleteReceipt(existing.receiptKey);
    }

    const receiptKey = await saveReceipt(req.user.id, req.file);
    const expense = await prisma.expense.update({
      where: { id: existing.id },
      data: { receiptKey },
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const url = createPresignedReceiptUrl(baseUrl, expense.id, receiptKey);

    res.status(201).json({ expense, receiptUrl: url });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/receipt-url', async (req, res, next) => {
  try {
    const existing = await prisma.expense.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing || !existing.receiptKey) {
      throw new NotFoundError('Receipt not found for this expense');
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const url = createPresignedReceiptUrl(baseUrl, existing.id, existing.receiptKey);
    res.json({ url });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.expense.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    if (existing.receiptKey) {
      await deleteReceipt(existing.receiptKey);
    }

    await prisma.expense.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
