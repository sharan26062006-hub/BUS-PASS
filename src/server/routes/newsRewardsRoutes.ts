import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  notifications,
  rewardTransactions,
  rewards,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { ensureSeeded } from '../services/seedService.ts';

const router = Router();

router.get('/news', async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db
      .select()
      .from(announcements)
      .where(eq(announcements.isPublished, true))
      .orderBy(desc(announcements.publishedAt));

    return res.json({ announcements: list });
  } catch (error) {
    console.error('Fetch news error:', error);
    return res.status(500).json({ error: 'Failed to load bus news.' });
  }
});

router.get('/rewards', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.authUser!.id;
    const [offers, history, userRows] = await Promise.all([
      db.select().from(rewards).where(eq(rewards.isActive, true)).orderBy(rewards.pointsRequired),
      db
        .select({
          transaction: rewardTransactions,
          title: rewards.title,
          discountAmount: rewards.discountAmount,
        })
        .from(rewardTransactions)
        .innerJoin(rewards, eq(rewardTransactions.rewardId, rewards.id))
        .where(eq(rewardTransactions.userId, userId))
        .orderBy(desc(rewardTransactions.createdAt)),
      db.select({ rewardPoints: users.rewardPoints }).from(users).where(eq(users.id, userId)).limit(1),
    ]);

    const claimedIds = new Set(history.map((h) => h.transaction.rewardId));

    return res.json({
      rewardPoints: userRows[0]?.rewardPoints ?? 0,
      offers: offers.map((o) => ({
        ...o,
        alreadyClaimed: claimedIds.has(o.id),
      })),
      history: history.map((h) => ({
        ...h.transaction,
        title: h.title,
        discountAmount: h.discountAmount,
      })),
    });
  } catch (error) {
    console.error('Fetch rewards error:', error);
    return res.status(500).json({ error: 'Failed to load rewards.' });
  }
});

router.post('/rewards/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ rewardId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid rewardId is required.' });
    }

    const userId = req.authUser!.id;
    const foundOffers = await db
      .select()
      .from(rewards)
      .where(and(eq(rewards.id, parsed.data.rewardId), eq(rewards.isActive, true)))
      .limit(1);

    if (foundOffers.length === 0) {
      return res.status(404).json({ error: 'Reward offer is not active or does not exist.' });
    }

    const offer = foundOffers[0];

    // Prevent duplicate claim
    const existingClaim = await db
      .select()
      .from(rewardTransactions)
      .where(and(eq(rewardTransactions.userId, userId), eq(rewardTransactions.rewardId, offer.id)))
      .limit(1);

    if (existingClaim.length > 0) {
      return res.status(409).json({ error: 'You have already claimed this reward offer.' });
    }

    // Atomic conditional point deduction
    const updatedUsers = await db
      .update(users)
      .set({
        rewardPoints: sql`${users.rewardPoints} - ${offer.pointsRequired}`,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, userId), gte(users.rewardPoints, offer.pointsRequired)))
      .returning({ rewardPoints: users.rewardPoints });

    if (updatedUsers.length === 0) {
      return res.status(400).json({ error: 'Insufficient reward points to claim this offer.' });
    }

    const voucherCode = `${offer.promoCode}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const [tx] = await db
      .insert(rewardTransactions)
      .values({
        userId,
        rewardId: offer.id,
        pointsSpent: offer.pointsRequired,
        voucherCode,
        status: 'Claimed',
      })
      .returning();

    await db.insert(notifications).values({
      userId,
      title: 'Reward Voucher Claimed',
      message: `Claimed "${offer.title}" (₹${offer.discountAmount} off). Use voucher code ${voucherCode} on your next pass application.`,
      type: 'success',
    });

    return res.status(201).json({
      message: 'Reward claimed successfully.',
      voucherCode,
      rewardPoints: updatedUsers[0].rewardPoints,
      transaction: tx,
    });
  } catch (error) {
    console.error('Claim reward error:', error);
    return res.status(500).json({ error: 'Failed to claim reward.' });
  }
});

export default router;
