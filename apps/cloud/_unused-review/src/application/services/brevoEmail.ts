
import brevo from "../../config/brevo";
import { newLogin } from "../../shared/types/email.types";
import formatDateTime from "../../shared/utils/emailHelper";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const APP_URL = process.env.APP_URL || "http://localhost:3000";

const SENDER = {
  name: process.env.BREVO_SENDER_NAME || "FORGE OPS",
  email: process.env.BREVO_SENDER_EMAIL!,
};

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface WelcomeEmail {
  name: string;
  email: string;
}

interface ForgotPasswordEmail {
  name: string;
  email: string;
  resetUrl: string;
  expiresInMinutes?: number;
}

interface PasswordResetEmail {
  name: string;
  email: string;
}

interface NewDeviceLoginEmail extends newLogin {}

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const escapeHtml = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[char];
  });

const validateUrl = (value: string): string => {
  const url = new URL(value);

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Invalid email action URL");
  }

  return escapeHtml(url.toString());
};

// --------------------------------------------------
// COMMON EMAIL LAYOUT
// --------------------------------------------------

const emailLayout = (
  title: string,
  subtitle: string,
  content: string
): string => {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>

<body style="
  margin:0;
  padding:30px 12px;
  background:#f3f4f6;
  font-family:Arial,sans-serif;
  color:#111827;
">

<table width="100%" cellpadding="0" cellspacing="0" role="presentation">
<tr>
<td align="center">

<table width="100%" cellpadding="0" cellspacing="0"
  role="presentation"
  style="
    max-width:560px;
    background:#ffffff;
    border-radius:12px;
    overflow:hidden;
  ">

<tr>
<td style="
  background:#111827;
  padding:30px;
  text-align:center;
">

<h1 style="
  margin:0;
  color:#ffffff;
  font-size:23px;
">
  ${escapeHtml(title)}
</h1>

<p style="
  margin:10px 0 0;
  color:#cbd5e1;
  font-size:14px;
">
  ${escapeHtml(subtitle)}
</p>

</td>
</tr>

<tr>
<td style="padding:30px;">

${content}

<p style="
  margin-top:28px;
  font-size:12px;
  line-height:1.6;
  color:#9ca3af;
">
  This is an automated notification from FORGE OPS.
  Please do not reply to this email.
</p>

</td>
</tr>

<tr>
<td style="
  background:#f9fafb;
  padding:20px;
  text-align:center;
">

<p style="
  margin:0;
  color:#6b7280;
  font-size:12px;
">
  &copy; ${new Date().getFullYear()} FORGE OPS.
  All rights reserved.
</p>

</td>
</tr>

</table>
</td>
</tr>
</table>

</body>
</html>`;
};

// --------------------------------------------------
// REUSABLE COMPONENTS
// --------------------------------------------------

const actionButton = (url: string, label: string): string => `
<table width="100%" cellpadding="0" cellspacing="0" role="presentation"
  style="margin-top:25px;">
<tr>
<td align="center">

<a href="${validateUrl(url)}"
style="
  display:inline-block;
  background:#2563eb;
  color:#ffffff;
  text-decoration:none;
  padding:14px 28px;
  border-radius:7px;
  font-size:14px;
  font-weight:bold;
">
  ${escapeHtml(label)}
</a>

</td>
</tr>
</table>
`;

const paragraph = (content: string): string => `
<p style="
  font-size:14px;
  line-height:1.7;
  color:#4b5563;
">
  ${content}
</p>
`;

const heading = (name: string): string => `
<h2 style="
  margin:0 0 16px;
  font-size:21px;
  color:#111827;
">
  Hello, ${escapeHtml(name)}
</h2>
`;

// --------------------------------------------------
// COMMON BREVO SENDER
// --------------------------------------------------

const sendEmail = async (
  email: string,
  subject: string,
  htmlContent: string
) => {
  try {
    const { messageId } =
      await brevo.transactionalEmails.sendTransacEmail({
        sender: SENDER,
        to: [{ email }],
        subject,
        htmlContent,
      });

    return { messageId };
  } catch (error) {
    console.error("Brevo email sending failed:", error);
    throw new Error("Unable to send email notification");
  }
};

// ==================================================
// 1. NEW REGISTRATION EMAIL
// ==================================================

const _new_register = async (user: WelcomeEmail) => {

  const content = `
    ${heading(user.name)}

    ${paragraph(`
      Welcome to <strong>FORGE OPS</strong>!
      Your account has been successfully created.
    `)}

    ${paragraph(`
      We're excited to have you onboard.
      You can now access your account and start exploring
      everything FORGE OPS has to offer.
    `)}

    ${actionButton(
      `${APP_URL}/login`,
      "Access Your Account"
    )}
  `;

  const html = emailLayout(
    "Welcome to FORGE OPS",
    "Your journey starts here",
    content
  );

  return sendEmail(
    user.email,
    "Welcome to FORGE OPS - Account Created",
    html
  );
};

// ==================================================
// 2. FORGOT PASSWORD EMAIL
// ==================================================

const _forgot_password = async (user: ForgotPasswordEmail) => {

  const expiresIn = user.expiresInMinutes ?? 15;

  const content = `
    ${heading(user.name)}

    ${paragraph(`
      We received a request to reset the password
      associated with your FORGE OPS account.
    `)}

    ${paragraph(`
      Click the button below to create a new password.
      This link will expire in
      <strong>${expiresIn} minutes</strong>.
    `)}

    ${actionButton(
      user.resetUrl,
      "Reset My Password"
    )}

    <div style="
      margin-top:24px;
      padding:16px;
      background:#fff7ed;
      border-left:4px solid #f59e0b;
    ">
      <p style="
        margin:0;
        color:#92400e;
        font-size:13px;
        line-height:1.6;
      ">
        If you did not request a password reset,
        you can safely ignore this email.
        Your current password will remain unchanged.
      </p>
    </div>
  `;

  const html = emailLayout(
    "Password Reset Request",
    "Secure your FORGE OPS account",
    content
  );

  return sendEmail(
    user.email,
    "Reset Your FORGE OPS Password",
    html
  );
};

// ==================================================
// 3. PASSWORD RESET SUCCESSFUL EMAIL
// ==================================================

const _reset_password = async (user: PasswordResetEmail) => {

  const formattedTimestamp = formatDateTime(new Date());

  const content = `
    ${heading(user.name)}

    ${paragraph(`
      Your FORGE OPS account password has been
      successfully changed.
    `)}

    <div style="
      background:#ecfdf5;
      border-left:4px solid #10b981;
      padding:16px;
      margin-top:20px;
    ">
      <p style="
        margin:0;
        color:#065f46;
        font-size:14px;
        font-weight:bold;
      ">
        Password Updated Successfully
      </p>

      <p style="
        margin:8px 0 0;
        color:#065f46;
        font-size:13px;
      ">
        Date: ${escapeHtml(formattedTimestamp.date)}
        <br>
        Time: ${escapeHtml(formattedTimestamp.time)} IST
      </p>
    </div>

    ${paragraph(`
      If you made this change, no further action is required.
      If you did not change your password, secure your account
      immediately.
    `)}

    ${actionButton(
      `${APP_URL}/login`,
      "Login to Your Account"
    )}
  `;

  const html = emailLayout(
    "Password Changed",
    "Your account security matters",
    content
  );

  return sendEmail(
    user.email,
    "FORGE OPS - Password Changed Successfully",
    html
  );
};

// ==================================================
// 4. NEW DEVICE LOGIN EMAIL
// ==================================================

const _new_device_logged_in = async (
  user: NewDeviceLoginEmail
) => {

  const formattedTimestamp = formatDateTime(new Date());

  const details: [string, unknown][] = [
    ["IP Address", user.ip],
    ["Device", user.device],
    ["Browser", user.browser],
    ["Operating System", user.os],
    ["Login Date", formattedTimestamp.date],
    ["Login Time", `${formattedTimestamp.time} IST`],
  ];

  const rows = details.map(([label, value]) => `
    <tr>
      <td style="
        padding:13px 16px;
        border-bottom:1px solid #e5e7eb;
        color:#6b7280;
        font-size:13px;
      ">
        ${escapeHtml(label)}
      </td>

      <td align="right" style="
        padding:13px 16px;
        border-bottom:1px solid #e5e7eb;
        color:#111827;
        font-size:13px;
        font-weight:bold;
      ">
        ${escapeHtml(value)}
      </td>
    </tr>
  `).join("");

  const content = `
    ${heading(user.name)}

    ${paragraph(`
      We detected a successful login to your account
      from a device or location.
      Here are the login details:
    `)}

    <table width="100%" cellpadding="0" cellspacing="0"
      role="presentation"
      style="
        background:#f9fafb;
        border:1px solid #e5e7eb;
        border-radius:8px;
      ">
      ${rows}
    </table>

    <div style="
      margin-top:24px;
      background:#fff7ed;
      border-left:4px solid #f59e0b;
      padding:16px;
    ">
      <p style="
        margin:0 0 8px;
        color:#92400e;
        font-size:14px;
        font-weight:bold;
      ">
        Wasn't you?
      </p>

      <p style="
        margin:0;
        color:#92400e;
        font-size:13px;
        line-height:1.6;
      ">
        If you don't recognize this activity,
        change your password and revoke suspicious
        active sessions immediately.
      </p>
    </div>

    ${actionButton(
      `${APP_URL}/login`,
      "Review Account Security"
    )}
  `;

  const html = emailLayout(
    "Security Alert",
    "New login detected on your account",
    content
  );

  return sendEmail(
    user.email,
    "New Login Detected - Security Alert",
    html
  );
};

// --------------------------------------------------
// EXPORTS
// --------------------------------------------------

export {
  _new_register,
  _forgot_password,
  _reset_password,
  _new_device_logged_in,
};
