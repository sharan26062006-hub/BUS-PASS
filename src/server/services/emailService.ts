import nodemailer from 'nodemailer';

export interface OtpDispatchResult {
  deliveredViaSmtp: boolean;
  smtpConfigured: boolean;
  previewCode?: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendOtpEmail(
  toEmail: string,
  otpCode: string,
  purpose: 'REGISTER_VERIFY' | 'RESET_PASSWORD'
): Promise<OtpDispatchResult> {
  const subject =
    purpose === 'REGISTER_VERIFY'
      ? 'TN Digital Pass — Email Verification OTP'
      : 'TN Digital Pass — Password Reset OTP';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 24px; color: #0f172a;">
      <h2 style="margin: 0 0 12px; color: #0b1f3a;">TN Digital Pass</h2>
      <p style="margin: 0 0 16px; font-size: 14px; color: #334155;">
        ${
          purpose === 'REGISTER_VERIFY'
            ? 'Use the verification code below to activate your TN Digital Pass commuter account.'
            : 'Use the verification code below to reset your TN Digital Pass password.'
        }
      </p>
      <div style="background: #f1f5f9; padding: 14px 20px; border-radius: 6px; font-size: 24px; font-weight: 700; letter-spacing: 6px; text-align: center; color: #0b1f3a;">
        ${otpCode}
      </div>
      <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">
        This code expires in 10 minutes. Do not share it with anyone.
      </p>
    </div>
  `;

  if (!isSmtpConfigured()) {
    return {
      deliveredViaSmtp: false,
      smtpConfigured: false,
      previewCode: otpCode,
    };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'TN Digital Pass <no-reply@tndigitalpass.gov.in>',
    to: toEmail,
    subject,
    html,
  });

  return {
    deliveredViaSmtp: true,
    smtpConfigured: true,
  };
}
