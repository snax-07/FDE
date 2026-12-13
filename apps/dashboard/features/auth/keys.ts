export const authKeys = {
  me: () => ["me"] as const,
  sessions: () => ["account", "sessions"] as const,
  loginHistory: () => ["account", "login-history"] as const,
  myInvitations: () => ["my-invitations"] as const,
  invitationPreview: (token: string | null) => ["invitation-preview", token] as const,
}
