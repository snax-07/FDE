import { z, type ZodType } from 'zod'
import { validationError } from '../domain/errors'

export function parse<T extends ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input ?? {})
  if (!result.success) {
    throw validationError(
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message, code: i.code })),
    )
  }
  return result.data
}

export const uuid = z.string().uuid('Must be a valid id')
export const idParams = z.object({ id: uuid })
export const tenantParams = z.object({ tenantId: uuid })
export const tenantIdParams = z.object({ tenantId: uuid, id: uuid })

/** Common list query: cursor-less offset pagination with hard caps. */
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.string().max(40).optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  q: z.string().trim().max(100).optional(),
})
export type Pagination = z.infer<typeof paginationQuery>

export function pageArgs(p: Pagination) {
  return { skip: (p.page - 1) * p.pageSize, take: p.pageSize }
}

export function pageMeta(p: Pagination, total: number) {
  return { page: p.page, pageSize: p.pageSize, total, totalPages: Math.max(1, Math.ceil(total / p.pageSize)) }
}

/** Only allow sorting by an explicit allow-list of columns (prevents arbitrary orderBy injection). */
export function sortBy<T extends string>(p: Pagination, allowed: readonly T[], fallback: T): Record<string, 'asc' | 'desc'> {
  const key = (allowed as readonly string[]).includes(p.sort ?? '') ? (p.sort as T) : fallback
  return { [key]: p.order }
}

export const nameField = z.string().trim().min(2).max(80)
export const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, digits and single hyphens')
export const descriptionField = z.string().trim().max(500).optional()
