import nodemailer from "nodemailer";

const smtpHost = process.env.SMTP_HOST ?? "localhost";
const smtpPort = Number(process.env.SMTP_PORT ?? 1025);
const smtpFrom = process.env.SMTP_FROM ?? "noreply@kart.local";

const transporter = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: false,
});

export async function handleSendOtpEmail(email: string, otp: string) {
  const info = await transporter.sendMail({
    from: `"Kart Security" <${smtpFrom}>`,
    to: email,
    subject: `${otp} is your Kart verification OTP`,
    text: `Your Kart login OTP is ${otp}. It is valid for 5 minutes. Never share this OTP with anyone.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 4px; overflow: hidden;">
        <div style="background: #2874F0; color: #ffffff; padding: 16px 20px;">
          <h2 style="margin: 0; font-style: italic;">Kart</h2>
        </div>
        <div style="padding: 20px; color: #212121;">
          <p style="margin-top: 0;">Use the verification code below to sign in to your Kart account:</p>
          <div style="background: #F1F3F6; padding: 14px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2874F0; border-radius: 4px;">
            ${otp}
          </div>
          <p style="font-size: 13px; color: #666; margin-top: 16px;">
            This OTP expires in <strong>5 minutes</strong>. If you didn't request this, you can safely ignore this email.
          </p>
        </div>
      </div>
    `,
  });

  console.info(`[worker] OTP email delivered to Mailpit (${email}) messageId=${info.messageId}`);
}
