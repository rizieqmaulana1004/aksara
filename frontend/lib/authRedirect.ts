/* Where a fresh login lands. Staff accounts (admin/super_admin)
   are console-only: they always go to /admin and the ?next=
   return path is ignored entirely — a staff member bounced to
   login from a novel chapter must not be forwarded back to the
   ordinary reader surface after signing in. Everyone else keeps
   their (already sanitized) return path. */
export function postLoginDestination(
  role: string | undefined | null,
  next: string,
): string {
  if (role === "admin" || role === "super_admin") return "/admin";
  return next;
}
