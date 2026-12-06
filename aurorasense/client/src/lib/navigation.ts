/**
 * Full page navigation. Used after the account is deleted so the app restarts
 * with no session and no datasets left in memory.
 */
export function hardNavigate(path: string) {
  window.location.replace(path);
}
