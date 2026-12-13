import type { FastifyReply, FastifyRequest } from 'fastify'
import { Prisma, type EdgeConnector } from '@prisma/client'
import ENV from '../../config/env'
import { prisma } from '../../infrastructure/database/client'
import { canonicalString, verifySignature } from '../../infrastructure/crypto/connector-signature'
import { unauthorized } from '../../domain/errors'
import { metrics } from '../../infrastructure/observability/metrics'
import { audit } from '../../modules/audit/audit.service'

declare module 'fastify' {
  interface FastifyRequest {
    connector?: EdgeConnector
    rawBody?: string
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NONCE = /^[A-Za-z0-9_-]{16,128}$/

/**
 * Authenticates an Edge Connector request. The connector id header only
 * *selects* a key; identity is proven by an Ed25519 signature over the method,
 * path, timestamp, nonce and body hash. Requests outside the clock-skew window
 * or reusing a nonce are rejected (replay protection). Revoked connectors are
 * rejected even with a valid signature.
 */
export async function verifyConnectorRequest(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const h = request.headers
  const id = String(h['x-forgeops-connector-id'] ?? '')
  const ts = String(h['x-forgeops-timestamp'] ?? '')
  const nonce = String(h['x-forgeops-nonce'] ?? '')
  const sig = String(h['x-forgeops-signature'] ?? '')
  const reject = async (reason: string, connector?: EdgeConnector | null) => {
    metrics.inc('security_events_total', { kind: `connector_${reason}` })
    if (connector) {
      await audit({ tenantId: connector.tenantId, action: 'connector.request_rejected', outcome: 'DENIED', actorType: 'connector', entityType: 'EdgeConnector', entityId: connector.id, ip: request.ip, requestId: String(request.id), metadata: { reason, path: request.routeOptions.url } })
    }
    return unauthorized('Connector authentication failed')
  }

  if (!UUID.test(id) || !/^\d{9,11}$/.test(ts) || !NONCE.test(nonce) || !sig) throw await reject('malformed')
  const skew = Math.abs(Date.now() / 1000 - Number(ts))
  const connector = await prisma.edgeConnector.findUnique({ where: { id } })
  if (!connector || !connector.publicKey) throw await reject('unknown')
  if (skew > ENV.CONNECTOR_SIGNATURE_SKEW_SECONDS) throw await reject('stale_timestamp', connector)

  // rawBody is captured by the JSON parser registered on this route tree. If a
  // request arrives with a body under some other content type, rawBody is unset
  // and the canonical string would be built over an empty-body hash — making a
  // signature captured from a body-less request reusable for any body at all.
  const hasBody = (request.headers['content-length'] ?? '0') !== '0' || Boolean(request.headers['transfer-encoding'])
  if (request.rawBody === undefined && hasBody) throw await reject('unsigned_body', connector)
  const canonical = canonicalString(request.method, request.url, ts, nonce, request.rawBody ?? '')
  if (!verifySignature(connector.publicKey, canonical, sig)) throw await reject('bad_signature', connector)
  if (connector.status === 'REVOKED') throw await reject('revoked', connector)

  try {
    await prisma.connectorNonce.create({
      data: { connectorId: connector.id, nonce, expiresAt: new Date((Number(ts) + ENV.CONNECTOR_SIGNATURE_SKEW_SECONDS * 2) * 1000) },
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw await reject('replay', connector)
    throw err
  }
  request.connector = connector
}

export function requireConnector(request: FastifyRequest): EdgeConnector {
  if (!request.connector) throw unauthorized('Connector authentication failed')
  return request.connector
}
