import logger from '../../config/logger'
import type { DomainEvent, EventHandler } from '../../application/ports/event-bus'

const handlers: EventHandler[] = []

export function subscribe(handler: EventHandler) {
  handlers.push(handler)
}

/**
 * In-process, best-effort fan-out. Call only after the transaction that made
 * the change has committed. Consumer failures are logged and never fail the
 * originating request. (Cross-process delivery would move to an outbox table;
 * see RESCURE.md.)
 */
export async function publish(event: DomainEvent): Promise<void> {
  await Promise.all(
    handlers.map((h) => h(event).catch((err) => logger.error({ err, eventType: event.type }, 'event consumer failed'))),
  )
}
