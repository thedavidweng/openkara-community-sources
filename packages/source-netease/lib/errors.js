/**
 * @param {"auth_required" | "session_expired" | "refused" | "network" | string} code
 * @param {string} message
 * @returns {Error & { code: string }}
 */
export function sourceError(code, message) {
  return Object.assign(new Error(message), { code });
}
