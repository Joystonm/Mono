/**
 * The name of the cookie that holds a local session.
 *
 * It lives in its own module because the request gate runs on the Edge
 * runtime, where the filesystem — and therefore the signing code — is not
 * available. The name is all the gate needs.
 */
export const SESSION_COOKIE = "mono_session";
