/**
 * The Cloud API origin. Must share a registrable domain with the dashboard so
 * the SameSite=Lax session cookie is sent — see
 * docs/infrastructure/05-networking-and-edge.md §5.1.
 */
export const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, "")

export const apiV1 = `${apiBaseUrl}/api/v1`
