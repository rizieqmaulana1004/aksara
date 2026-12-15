// Notification deep links. Older suggestion_new rows point at
// /studio?view=comments (reader-comments inbox, no chapter
// context); rewrite them from the payload so existing
// notifications land in the chapter's suggestion mode too.

export function notificationHref(notification: {
  kind: string;
  href: string;
  payload: { novel_slug?: string; chapter_number?: number };
}): string {
  if (
    notification.kind === "suggestion_new" &&
    notification.payload.novel_slug &&
    typeof notification.payload.chapter_number === "number" &&
    notification.payload.chapter_number >= 1
  ) {
    return `/studio/write/${encodeURIComponent(notification.payload.novel_slug)}/${notification.payload.chapter_number}?panel=suggestions`;
  }
  return notification.href || "/studio";
}
