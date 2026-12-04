import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  busRoutes,
  digitalPasses,
  notifications,
  passApplications,
  payments,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import {
  createGatewayOrder,
  generateTestPaymentSignature,
  isRazorpayLiveConfigured,
  verifyRazorpaySignature,
  verifyWebhookSignature,
} from '../services/paymentService.ts';
import {
  ensurePassQrPersisted,
  ensurePassSecurityFields,
  isPassApprovedForQr,
  issueDigitalPassIfEligible,
} from './passRoutes.ts';
import { ensureSeeded } from '../services/seedService.ts';
import { getIO } from '../sockets/socketHandler.ts';
import {
  findMatchingOfficialRoutes,
  formatDetectedBusNumbers,
} from '../../data/officialBusRoutes.ts';
import { getFixedPassPrice } from '../../data/passPricing.ts';

const router = Router();

router.post('/create-order', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      applicationId: z.number().int().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid applicationId is required.' });
    }

    const userId = req.authUser!.id;
    const apps = await db
      .select()
      .from(passApplications)
      .where(
        and(
          eq(passApplications.id, parsed.data.applicationId),
          eq(passApplications.userId, userId)
        )
      )
      .limit(1);

    if (apps.length === 0) {
      return res.status(404).json({ error: 'Pass application not found.' });
    }

    const app = apps[0];
    if (app.paymentStatus === 'Paid') {
      return res.status(400).json({ error: 'Payment already completed for this application.' });
    }
    if (app.applicationStatus === 'Rejected') {
      return res.status(400).json({ error: 'Cannot pay for a rejected application.' });
    }

    const order = await createGatewayOrder(app.amount, app.applicationCode);

    const [paymentRecord] = await db
      .insert(payments)
      .values({
        userId,
        applicationId: app.id,
        orderId: order.orderId,
        amount: app.amount,
        currency: 'INR',
        gatewayMode: order.mode,
        status: 'Pending',
      })
      .returning();

    return res.json({
      order,
      payment: paymentRecord,
      application: {
        id: app.id,
        applicationCode: app.applicationCode,
        amount: app.amount,
        validity: app.validity,
        category: app.category,
        fullName: app.fullName,
        email: app.email,
        phone: app.phone,
      },
    });
  } catch (error) {
    console.error('Create order error:', error);
    return res.status(500).json({ error: 'Failed to create payment order.' });
  }
});

async function finalizeSuccessfulPayment(
  orderId: string,
  paymentId: string,
  signature: string,
  req?: any
) {
  const existingPayments = await db
    .select()
    .from(payments)
    .where(eq(payments.orderId, orderId))
    .limit(1);

  if (existingPayments.length === 0) {
    throw new Error('Order not found');
  }

  const pay = existingPayments[0];
  if (pay.status === 'Success') {
    const pass = await issueDigitalPassIfEligible(pay.applicationId, req);
    return { payment: pay, pass, alreadyProcessed: true };
  }

  const [updatedPayment] = await db
    .update(payments)
    .set({
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      status: 'Success',
      updatedAt: new Date(),
    })
    .where(eq(payments.id, pay.id))
    .returning();

  await db
    .update(passApplications)
    .set({ paymentStatus: 'Paid', updatedAt: new Date() })
    .where(eq(passApplications.id, pay.applicationId));

  // Award 20 loyalty reward points on confirmed payment
  await db
    .update(users)
    .set({ rewardPoints: sql`${users.rewardPoints} + 20`, updatedAt: new Date() })
    .where(eq(users.id, pay.userId));

  const issuedPass = await issueDigitalPassIfEligible(pay.applicationId, req);
  const isActivated = issuedPass?.status === 'Active';

  await db.insert(notifications).values({
    userId: pay.userId,
    title: isActivated ? 'Payment Confirmed & Digital Pass Issued' : 'Payment Confirmed',
    message: isActivated
      ? `Payment of ₹${pay.amount} verified. Digital Pass ${issuedPass.passCode} is now Active.`
      : `Payment of ₹${pay.amount} verified. Your digital pass QR will activate upon administrator approval.`,
    type: 'success',
  });

  const io = getIO();
  io?.to(`user:${pay.userId}`).emit('notification:new', {
    title: isActivated ? 'Digital Pass Active' : 'Payment Confirmed',
    amount: pay.amount,
  });

  return { payment: updatedPayment, pass: issuedPass, alreadyProcessed: false };
}

router.post('/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      razorpay_order_id: z.string().min(4),
      razorpay_payment_id: z.string().min(4),
      razorpay_signature: z.string().min(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Incomplete payment verification payload.' });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

    const existing = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, razorpay_order_id), eq(payments.userId, req.authUser!.id)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Payment order not found for your account.' });
    }

    const isValid = verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );

    if (!isValid) {
      await db
        .update(payments)
        .set({ status: 'Failed', updatedAt: new Date() })
        .where(eq(payments.id, existing[0].id));
      await db
        .update(passApplications)
        .set({ paymentStatus: 'Failed', updatedAt: new Date() })
        .where(eq(passApplications.id, existing[0].applicationId));
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    await ensureSeeded();
    const result = await finalizeSuccessfulPayment(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      req
    );

    return res.json({
      message: 'Payment verified and recorded.',
      payment: result.payment,
      pass: result.pass,
    });
  } catch (error) {
    console.error('Verify payment error:', error);
    return res.status(500).json({ error: 'Payment verification failed.' });
  }
});

// Razorpay Test Mode Sandbox authorization endpoint (only active when live Razorpay keys are not set)
router.post('/sandbox-authorize', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (isRazorpayLiveConfigured()) {
      return res.status(400).json({ error: 'Live Razorpay Test keys are active; use Razorpay Checkout.' });
    }

    const schema = z.object({
      orderId: z.string().min(4),
      outcome: z.enum(['success', 'failed']).default('success'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid sandbox authorization payload.' });
    }

    const existing = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, parsed.data.orderId), eq(payments.userId, req.authUser!.id)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (parsed.data.outcome === 'failed') {
      await db
        .update(payments)
        .set({ status: 'Failed', updatedAt: new Date() })
        .where(eq(payments.id, existing[0].id));
      await db
        .update(passApplications)
        .set({ paymentStatus: 'Failed', updatedAt: new Date() })
        .where(eq(passApplications.id, existing[0].applicationId));
      return res.status(402).json({ error: 'Test payment marked as Failed.' });
    }

    const paymentId = `pay_tn_test_${crypto.randomBytes(6).toString('hex')}`;
    const signature = generateTestPaymentSignature(parsed.data.orderId, paymentId);
    const verified = verifyRazorpaySignature(parsed.data.orderId, paymentId, signature);
    if (!verified) {
      return res.status(500).json({ error: 'HMAC verification mismatch.' });
    }

    await ensureSeeded();
    const result = await finalizeSuccessfulPayment(parsed.data.orderId, paymentId, signature, req);
    return res.json({
      message: 'Razorpay Test Sandbox payment verified.',
      payment: result.payment,
      pass: result.pass,
    });
  } catch (error) {
    console.error('Sandbox payment error:', error);
    return res.status(500).json({ error: 'Failed to process test payment.' });
  }
});

router.post('/webhook', async (req, res) => {
  try {
    await ensureSeeded();
    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = JSON.stringify(req.body || {});
    if (!signature || !verifyWebhookSignature(rawBody, signature)) {
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    const event = req.body?.event;
    if (event === 'payment.captured') {
      const entity = req.body?.payload?.payment?.entity;
      if (entity?.order_id && entity?.id) {
        await finalizeSuccessfulPayment(entity.order_id, entity.id, signature, req);
      }
    }
    return res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

router.get('/wallet', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.authUser!.id;
    const rows = await db
      .select({
        payment: payments,
        applicationCode: passApplications.applicationCode,
        source: passApplications.source,
        destination: passApplications.destination,
        busNumber: passApplications.busNumber,
        validity: passApplications.validity,
      })
      .from(payments)
      .leftJoin(passApplications, eq(payments.applicationId, passApplications.id))
      .where(eq(payments.userId, userId))
      .orderBy(desc(payments.createdAt));

    const txs = rows.map((r) => ({
      ...r.payment,
      applicationCode: r.applicationCode,
      source: r.source,
      destination: r.destination,
      busNumber: r.busNumber,
      validity: r.validity,
    }));

    const totalSpent = txs
      .filter((t) => t.status === 'Success')
      .reduce((sum, t) => sum + t.amount, 0);

    // Fetch latest issued digital pass for the wallet top card showcase
    const passRows = await db
      .select({
        pass: digitalPasses,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        applicationCode: passApplications.applicationCode,
        applicationStatus: passApplications.applicationStatus,
        paymentStatus: passApplications.paymentStatus,
        amount: passApplications.amount,
      })
      .from(digitalPasses)
      .leftJoin(busRoutes, eq(digitalPasses.routeId, busRoutes.id))
      .leftJoin(passApplications, eq(digitalPasses.applicationId, passApplications.id))
      .where(eq(digitalPasses.userId, userId))
      .orderBy(desc(digitalPasses.createdAt))
      .limit(1);

    let latestPass: any = null;
    if (passRows.length > 0) {
      const secured = await ensurePassSecurityFields(passRows[0].pass);
      let effectiveStatus = secured.status;
      if (effectiveStatus === 'Active' && secured.expiryDate.getTime() < Date.now()) {
        effectiveStatus = 'Expired';
        await db
          .update(digitalPasses)
          .set({ status: 'Expired' })
          .where(eq(digitalPasses.id, secured.id));
      }
      const applicationStatus = passRows[0].applicationStatus || 'Approved';
      const approvedForQr = isPassApprovedForQr(effectiveStatus, applicationStatus);
      const persistedQr = await ensurePassQrPersisted(
        secured,
        effectiveStatus,
        applicationStatus,
        req
      );
      latestPass = {
        ...persistedQr.pass,
        cardPassword: approvedForQr ? persistedQr.pass.cardPassword : null,
        applicationCode: passRows[0].applicationCode || persistedQr.pass.passCode,
        paymentStatus: passRows[0].paymentStatus || 'Paid',
        amount: passRows[0].amount ?? getFixedPassPrice(persistedQr.pass.validity),
        busNumber:
          persistedQr.pass.busNumber ||
          formatDetectedBusNumbers(
            findMatchingOfficialRoutes(persistedQr.pass.source, persistedQr.pass.destination)
          ) ||
          null,
        status: effectiveStatus,
        applicationStatus,
        routeCode: passRows[0].routeCode,
        routeName: passRows[0].routeName,
        verifyUrl: persistedQr.verifyUrl,
        qrDataUrl: persistedQr.qrDataUrl,
        qrBaseConfigured: persistedQr.isPublicDomainConfigured,
      };
    }

    return res.json({
      latestPass,
      summary: {
        totalSpent,
        successfulCount: txs.filter((t) => t.status === 'Success').length,
        pendingCount: txs.filter((t) => t.status === 'Pending').length,
        failedCount: txs.filter((t) => t.status === 'Failed').length,
        refundedCount: txs.filter((t) => t.status === 'Refunded' || t.refundStatus === 'Processed').length,
      },
      transactions: txs,
    });
  } catch (error) {
    console.error('Wallet ledger error:', error);
    return res.status(500).json({ error: 'Failed to load transaction history.' });
  }
});

export default router;
