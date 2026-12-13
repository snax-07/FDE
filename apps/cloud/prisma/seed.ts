/**
 * Optional bootstrap: creates (or promotes) a platform administrator from
 * SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD. Creates no tenants and no sample data.
 *   SEED_ADMIN_EMAIL=you@company.com SEED_ADMIN_PASSWORD='…' npm run db:seed
 */
import bcrypt from 'bcrypt'
import { prisma } from '../src/infrastructure/database/client'
import { assertPasswordStrength } from '../src/modules/auth/password-policy'

const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase()
const password = process.env.SEED_ADMIN_PASSWORD
if (!email || !password) {
  console.log('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set; nothing to seed.')
  process.exit(0)
}
if (password.length < 12) throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters')
assertPasswordStrength(password, email)

const existing = await prisma.user.findUnique({ where: { emailNormalized: email } })
if (existing) {
  await prisma.user.update({ where: { id: existing.id }, data: { platformRole: 'PLATFORM_ADMIN', canCreateTenants: true } })
  console.log(`Promoted ${email} to PLATFORM_ADMIN`)
} else {
  await prisma.user.create({
    data: { email, emailNormalized: email, passwordHash: await bcrypt.hash(password, 12), displayName: 'Administrator', platformRole: 'PLATFORM_ADMIN', canCreateTenants: true, emailVerifiedAt: new Date(), passwordChangedAt: new Date() },
  })
  console.log(`Created PLATFORM_ADMIN ${email}`)
}
await prisma.$disconnect()
