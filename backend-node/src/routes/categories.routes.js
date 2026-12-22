import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { NotFoundError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a hex code like #6366f1').optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      where: { userId: req.user.id },
      orderBy: { name: 'asc' },
    });
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = categorySchema.parse(req.body);
    const category = await prisma.category.create({
      data: {
        userId: req.user.id,
        name: data.name,
        color: data.color ?? '#6366f1',
      },
    });
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = categorySchema.partial().parse(req.body);
    const existing = await prisma.category.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      throw new NotFoundError('Category not found');
    }

    const category = await prisma.category.update({
      where: { id: existing.id },
      data,
    });
    res.json({ category });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.category.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      throw new NotFoundError('Category not found');
    }

    await prisma.category.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
