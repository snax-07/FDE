import { api, apiList } from "@/lib/api/client"
import { tenantPath, type Paged } from "@/features/shared/types"
import type {
  Connector,
  ConnectorDetail,
  ConnectorFilters,
  CreateConnectorInput,
  Enrollment,
  UpdateConnectorInput,
} from "./types"

export const connectorsApi = {
  list: (t: string, filters: ConnectorFilters = {}): Promise<Paged<Connector>> =>
    apiList<Connector>(`${tenantPath(t)}/connectors`, { query: filters }),

  get: (t: string, id: string): Promise<ConnectorDetail> =>
    api<ConnectorDetail>(`${tenantPath(t)}/connectors/${id}`),

  /** The enrollment token in the response is shown once and never stored in readable form. */
  create: (t: string, body: CreateConnectorInput): Promise<{ connector: Connector } & Enrollment> =>
    api<{ connector: Connector } & Enrollment>(`${tenantPath(t)}/connectors`, { method: "POST", body }),

  /** Only works while the connector has never enrolled. */
  regenerateEnrollment: (t: string, id: string): Promise<Enrollment> =>
    api<Enrollment>(`${tenantPath(t)}/connectors/${id}/enrollment-token`, { method: "POST" }),

  update: (t: string, id: string, body: UpdateConnectorInput): Promise<Connector> =>
    api<Connector>(`${tenantPath(t)}/connectors/${id}`, { method: "PATCH", body }),

  /** One-way. Also fails every queued and running run on this connector. */
  revoke: (t: string, id: string): Promise<Connector> =>
    api<Connector>(`${tenantPath(t)}/connectors/${id}/revoke`, { method: "POST" }),
}
