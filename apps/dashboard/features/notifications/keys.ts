export const notificationKeys = {
  all: () => ["notifications"] as const,
  list: (unreadOnly: boolean) => [...notificationKeys.all(), { unreadOnly }] as const,
}
