import resend from '../../config/resend'
import { newLogin } from '../../shared/types/email.types'
import formatDateTime from '../../shared/utils/emailHelper';





const securityUrl = "http://localhost:3000/login"

const _new_device_logged_in = async (user : newLogin) => {
    try {

        const formattedTimestamp = formatDateTime(new Date(Date.now()))
        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Login Detected</title>
</head>
<body style="margin:0;padding:30px 12px;background:#f3f4f6;font-family:Arial,sans-serif;color:#111827;">

<table width="100%" cellpadding="0" cellspacing="0" role="presentation">
<tr><td align="center">

<table width="100%" cellpadding="0" cellspacing="0" role="presentation"
style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">

<tr>
<td style="background:#111827;padding:30px;text-align:center;">
<h1 style="margin:0;color:#ffffff;font-size:23px;">Security Alert</h1>
<p style="margin:10px 0 0;color:#cbd5e1;font-size:14px;">
New login detected on your account
</p>
</td>
</tr>

<tr>
<td style="padding:30px;">

<h2 style="margin:0 0 16px;font-size:21px;">
Hello, ${user.name}
</h2>

<p style="font-size:14px;line-height:1.7;color:#4b5563;">
We detected a successful login to your account from a new device
or location. Here are the login user:
</p>

<table width="100%" cellpadding="0" cellspacing="0" role="presentation"
style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;">

${[
  ["IP Address", user.ip],
  ["Device", user.device],
  ["Browser", user.browser],
  ["Operating System", user.os],
  ["Login Date", formattedTimestamp.date],
  ["Login Time", `${formattedTimestamp.time} IST`],
].map(([label, value]) => `
<tr>
<td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-size:13px;">
${label}
</td>
<td align="right" style="padding:13px 16px;border-bottom:1px solid #e5e7eb;color:#111827;font-size:13px;font-weight:bold;">
${value}
</td>
</tr>
`).join("")}

</table>

<table width="100%" cellpadding="0" cellspacing="0" role="presentation"
style="margin-top:24px;background:#fff7ed;border-left:4px solid #f59e0b;">
<tr><td style="padding:16px;">
<p style="margin:0 0 8px;color:#92400e;font-size:14px;font-weight:bold;">
Wasn't you?
</p>
<p style="margin:0;color:#92400e;font-size:13px;line-height:1.6;">
If you don't recognize this activity, change your password and
revoke any suspicious active sessions immediately.
</p>
</td></tr>
</table>

<table width="100%" cellpadding="0" cellspacing="0" role="presentation"
style="margin-top:25px;">
<tr><td align="center">
<a href="${securityUrl}"
style="display:inline-block;background:#2563eb;color:#ffffff;
text-decoration:none;padding:14px 28px;border-radius:7px;
font-size:14px;font-weight:bold;">
Review Account Security
</a>
</td></tr>
</table>

<p style="margin-top:25px;font-size:12px;line-height:1.6;color:#9ca3af;">
This is an automated security notification. Please do not reply.
</p>

</td>
</tr>

<tr>
<td style="background:#f9fafb;padding:20px;text-align:center;">
<p style="margin:0;color:#6b7280;font-size:12px;">
© ${new Date().getFullYear()} FORGE OPS. All rights reserved.
</p>
</td>
</tr>

</table>
</td></tr>
</table>
</body>
</html>`;

  const { data, error } = await resend.emails.send({
    from: "FORGE OPS <onboarding@resend.dev>",
    to: user.email,
    subject: "New Login Detected - Security Alert",
    html,
  });

  if (error) {
    console.error("Failed to send new login email:", error);
    throw new Error("Unable to send login notification email");
  }

  return data;

    } catch (error) {
        throw new Error((error as any).message || "Error in mail service !")
    }
}



export {
    _new_device_logged_in
}