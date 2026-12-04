import crypto from 'node:crypto';
import Razorpay from 'razorpay';

const TEST_SIGNING_SECRET =
  process.env.RAZORPAY_KEY_SECRET || process.env.JWT_SECRET || 'tn-digital-pass-razorpay-test-secret';

export function isRazorpayLiveConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export async function createGatewayOrder(amountInr: number, receipt: string) {
  const amountPaise = Math.round(amountInr * 100);

  if (isRazorpayLiveConfigured()) {
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID!,
      key_secret: process.env.RAZORPAY_KEY_SECRET!,
    });

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
    });

    return {
      orderId: order.id,
      amountPaise: Number(order.amount),
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID!,
      mode: 'RAZORPAY_TEST' as const,
      isExternalGateway: true,
    };
  }

  const sandboxOrderId = `order_tn_${crypto.randomBytes(8).toString('hex')}`;
  return {
    orderId: sandboxOrderId,
    amountPaise,
    currency: 'INR',
    keyId: 'rzp_test_sandbox_unconfigured',
    mode: 'RAZORPAY_SANDBOX' as const,
    isExternalGateway: false,
  };
}

export function generateTestPaymentSignature(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_SIGNING_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const expected = crypto
    .createHmac('sha256', TEST_SIGNING_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || TEST_SIGNING_SECRET;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
