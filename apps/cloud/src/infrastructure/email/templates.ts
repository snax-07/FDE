/**
 * Transactional email templates (HTML layout carried over from the original
 * brevoEmail service). Every interpolated value is escaped; links are validated
 * to be http(s). Templates return { subject, html, text } and never send.
 */
import formatDateTime from '../../shared/utils/emailHelper'

export type EmailMessage = { to: string; subject: string; html: string; text: string }

export const escapeHtml = (value: unknown): string =>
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
  This is an automated notification from ForgeOps.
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
  &copy; ${new Date().getFullYear()} ForgeOps.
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


const name = (n?: string | null) => n || 'there'

export function verifyEmailTemplate(to: string, displayName: string | null, url: string): EmailMessage {
  const html = emailLayout('Verify your email', 'Confirm your ForgeOps account', `
    ${heading(name(displayName))}
    ${paragraph('Confirm this email address to finish setting up your ForgeOps account. The link expires in 24 hours.')}
    ${actionButton(url, 'Verify email')}`)
  return { to, subject: 'Verify your ForgeOps email', html, text: `Verify your email address (expires in 24 hours): ${url}` }
}

export function registrationAttemptTemplate(to: string, appUrl: string): EmailMessage {
  const html = emailLayout('Sign-up attempt', 'Someone tried to register with your email', `
    ${paragraph('Someone tried to create a ForgeOps account with this email address, which already has an account. If this was you, sign in or reset your password. Otherwise you can ignore this message.')}
    ${actionButton(`${appUrl}/login`, 'Sign in')}`)
  return { to, subject: 'ForgeOps sign-up attempt', html, text: `Someone tried to register with this email. Sign in at ${appUrl}/login or ignore this message.` }
}

export function passwordResetTemplate(to: string, displayName: string | null, url: string): EmailMessage {
  const html = emailLayout('Reset your password', 'Password reset requested', `
    ${heading(name(displayName))}
    ${paragraph('We received a request to reset your ForgeOps password. This link expires in 60 minutes and can be used once.')}
    ${actionButton(url, 'Reset password')}
    ${paragraph('If you did not request this, you can ignore this email; your password will not change.')}`)
  return { to, subject: 'Reset your ForgeOps password', html, text: `Reset your password (expires in 60 minutes): ${url}` }
}

export function passwordChangedTemplate(to: string, displayName: string | null, appUrl: string): EmailMessage {
  const t = formatDateTime(new Date())
  const html = emailLayout('Password changed', 'Your password was updated', `
    ${heading(name(displayName))}
    ${paragraph(`Your ForgeOps password was changed on ${escapeHtml(t.date)} at ${escapeHtml(t.time)}. All other sessions were signed out.`)}
    ${paragraph('If you did not do this, reset your password immediately.')}
    ${actionButton(`${appUrl}/forgot-password`, 'Reset password')}`)
  return { to, subject: 'Your ForgeOps password was changed', html, text: `Your password was changed. If this was not you, reset it at ${appUrl}/forgot-password` }
}

export function newLoginTemplate(to: string, displayName: string | null, d: { ip: string; device: string; browser: string; os: string }, appUrl: string): EmailMessage {
  const t = formatDateTime(new Date())
  const rows = ([['IP address', d.ip], ['Device', d.device], ['Browser', d.browser], ['Operating system', d.os], ['Date', t.date], ['Time', t.time]] as const)
    .map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b7280;font-size:13px;">${escapeHtml(k)}</td><td style="padding:6px 0;font-size:13px;text-align:right;">${escapeHtml(v)}</td></tr>`).join('')
  const html = emailLayout('New sign-in', 'A new session was started on your account', `
    ${heading(name(displayName))}
    ${paragraph('Your ForgeOps account was just signed in to:')}
    <table width="100%" role="presentation">${rows}</table>
    ${paragraph('If this was not you, change your password and revoke unknown sessions.')}
    ${actionButton(`${appUrl}/account`, 'Review sessions')}`)
  return { to, subject: 'New sign-in to ForgeOps', html, text: `New sign-in from ${d.browser} on ${d.os} (IP ${d.ip}). Review sessions at ${appUrl}/account` }
}

export function accountLockedTemplate(to: string, minutes: number, appUrl: string): EmailMessage {
  const html = emailLayout('Sign-in temporarily locked', 'Too many failed attempts', `
    ${paragraph(`Several failed sign-in attempts were made on your ForgeOps account, so sign-in is paused for ${minutes} minutes.`)}
    ${paragraph('If these attempts were not yours, we recommend resetting your password.')}
    ${actionButton(`${appUrl}/forgot-password`, 'Reset password')}`)
  return { to, subject: 'ForgeOps sign-in temporarily locked', html, text: `Too many failed sign-ins; locked for ${minutes} minutes. Reset your password at ${appUrl}/forgot-password` }
}

export function invitationTemplate(to: string, tenantName: string, inviter: string, roleName: string, url: string): EmailMessage {
  const html = emailLayout('You are invited', `Join ${tenantName} on ForgeOps`, `
    ${paragraph(`${escapeHtml(inviter)} invited you to join <strong>${escapeHtml(tenantName)}</strong> as <strong>${escapeHtml(roleName)}</strong>. The invitation expires in 7 days.`)}
    ${actionButton(url, 'Accept invitation')}`)
  return { to, subject: `Invitation to ${tenantName} on ForgeOps`, html, text: `${inviter} invited you to ${tenantName} as ${roleName}. Accept (expires in 7 days): ${url}` }
}
