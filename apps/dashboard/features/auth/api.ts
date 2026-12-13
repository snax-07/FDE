import { api } from "@/lib/api/client"
import type { InvitationPreview, LoginAttempt, Me, MyInvitation, Session } from "./types"

export const authApi = {
  me: (): Promise<Me> => api<Me>("/auth/me"),

  sessions: (): Promise<Session[]> => api<Session[]>("/account/sessions"),
  loginHistory: (): Promise<LoginAttempt[]> => api<LoginAttempt[]>("/account/login-history"),

  revokeSession: (id: string): Promise<void> =>
    api<void>(`/account/sessions/${id}`, { method: "DELETE" }),

  revokeOtherSessions: (): Promise<{ revoked: number }> =>
    api<{ revoked: number }>("/account/sessions/revoke-others", { method: "POST" }),

  updateProfile: (displayName: string): Promise<Me["user"]> =>
    api<Me["user"]>("/account/profile", { method: "PATCH", body: { displayName } }),

  changePassword: (body: { currentPassword: string; newPassword: string }): Promise<void> =>
    api<void>("/auth/password/change", { method: "POST", body }),

  /** Public: the accept page shows who invited you before you sign in. */
  previewInvitation: (token: string): Promise<InvitationPreview> =>
    api<InvitationPreview>("/invitations/preview", { method: "POST", body: { token } }),

  acceptInvitationByToken: (token: string): Promise<{ tenantId: string; tenantName: string }> =>
    api<{ tenantId: string; tenantName: string }>("/invitations/accept", { method: "POST", body: { token } }),

  myInvitations: (): Promise<MyInvitation[]> => api<MyInvitation[]>("/invitations"),

  decideInvitation: (id: string, decision: "accept" | "decline"): Promise<{ tenantId?: string; tenantName?: string }> =>
    api<{ tenantId?: string; tenantName?: string }>(`/invitations/${id}/${decision}`, { method: "POST" }),
}
