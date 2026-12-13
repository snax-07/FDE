import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import ENV from '../../config/env'
import logger from '../../config/logger'
import type { EmailMessage } from './templates'

export interface Mailer {
  readonly name: string
  send(message: EmailMessage): Promise<void>
}

/** Brevo transactional email (existing provider). Loaded lazily so a missing key never crashes boot. */
class BrevoMailer implements Mailer {
  readonly name = 'brevo'
  private clientPromise: Promise<{ transactionalEmails: { sendTransacEmail(args: unknown): Promise<unknown> } }> | null = null
  constructor(private apiKey: string, private sender: { email: string; name: string }) {}
  private client() {
    this.clientPromise ??= import('@getbrevo/brevo').then(({ BrevoClient }) => new BrevoClient({ apiKey: this.apiKey, timeoutInSeconds: 15, maxRetries: 2 }) as never)
    return this.clientPromise
  }
  async send(m: EmailMessage) {
    const c = await this.client()
    await c.transactionalEmails.sendTransacEmail({ sender: this.sender, to: [{ email: m.to }], subject: m.subject, htmlContent: m.html, textContent: m.text })
  }
}

/**
 * Development/test outbox: writes each message to MAIL_OUTBOX_DIR as JSON so
 * links (verification, reset, invitation) can be opened locally. Never used in
 * production — tokens are therefore never written to application logs.
 */
class FileOutboxMailer implements Mailer {
  readonly name = 'file-outbox'
  readonly sent: EmailMessage[] = []
  async send(m: EmailMessage) {
    this.sent.push(m)
    if (ENV.NODE_ENV === 'test') return
    const dir = path.resolve(process.cwd(), ENV.MAIL_OUTBOX_DIR)
    await mkdir(dir, { recursive: true })
    const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.json`)
    await writeFile(file, JSON.stringify(m, null, 2), { mode: 0o600 })
    logger.info({ to: m.to, subject: m.subject, file: path.basename(file) }, 'email written to local outbox')
  }
}

class UnconfiguredMailer implements Mailer {
  readonly name = 'unconfigured'
  async send(m: EmailMessage) {
    throw new Error(`Email delivery is not configured (subject: ${m.subject})`)
  }
}

function createMailer(): Mailer {
  const key = ENV.BREVO_API_KEY ?? ENV.DEV_BREVO_API_KEY
  if (key && ENV.BREVO_SENDER_EMAIL && ENV.NODE_ENV !== 'test') return new BrevoMailer(key, { email: ENV.BREVO_SENDER_EMAIL, name: ENV.BREVO_SENDER_NAME })
  if (ENV.NODE_ENV !== 'production') return new FileOutboxMailer()
  return new UnconfiguredMailer()
}

export const mailer: Mailer = createMailer()

/** Test helper: messages captured by the outbox mailer. */
export function sentMail(): EmailMessage[] {
  return mailer instanceof FileOutboxMailer ? mailer.sent : []
}

/** Fire-and-forget send. Delivery failures are logged, never surfaced (no account enumeration). */
export function sendMailSafely(message: EmailMessage): Promise<void> {
  return mailer.send(message).catch((err) => {
    logger.error({ err: { message: (err as Error).message }, subject: message.subject }, 'email delivery failed')
  })
}
