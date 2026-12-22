import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';

const router = Router();

const DEFAULT_CATEGORIES = [
  { name: 'Food', color: '#ef4444' },
  { name: 'Transport', color: '#3b82f6' },
  { name: 'Rent', color: '#8b5cf6' },
  { name: 'Utilities', color: '#f59e0b' },
  { name: 'Shopping', color: '#ec4899' },
  { name: 'Entertainment', color: '#10b981' },
  { name: 'Health', color: '#06b6d4' },
  { name: 'Education', color: '#6366f1' },
  { name: 'Career', color: '#0ea5e9' },
  { name: 'Other', color: '#6b7280' },
];

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN }
  );
}

router.post('/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new ConflictError('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        categories: {
          create: DEFAULT_CATEGORIES,
        },
      },
      select: { id: true, name: true, email: true, createdAt: true },
    });

    const token = signToken(user);
    res.status(201).json({ user, token });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email: data.email } });
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = signToken(user);
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
      token,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, name: true, email: true, createdAt: true },
    });
    if (!user) {
      throw new UnauthorizedError('User not found');
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

export default router;
