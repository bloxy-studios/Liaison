/**
 * Next.js Proxy (formerly Middleware; renamed in Next 16).
 *
 * In hosted mode it runs WorkOS AuthKit session management. In self mode there
 * is no third-party auth, so it is a pass-through. WorkOS is imported lazily so
 * self deployments need no WorkOS env at all.
 */
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  // Read defensively (not via getEnv(), which can throw in middleware): any value
  // other than an explicit "hosted" is treated as self — no WorkOS dependency.
  const mode = (process.env.DEPLOYMENT_MODE ?? "self").toLowerCase();
  if (mode !== "hosted") {
    return NextResponse.next();
  }
  const { authkitMiddleware } = await import("@workos-inc/authkit-nextjs");
  // No middlewareAuth → refresh the session only; pages enforce sign-in via withAuth.
  return authkitMiddleware()(request, event);
}

export const config = {
  // Run on app routes; skip static assets and files with an extension.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.).*)"],
};
