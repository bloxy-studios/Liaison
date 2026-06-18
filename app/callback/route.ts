/**
 * WorkOS AuthKit OAuth callback (hosted mode). Must match
 * NEXT_PUBLIC_WORKOS_REDIRECT_URI. Unused in self mode.
 */
import { handleAuth } from "@workos-inc/authkit-nextjs";

export const GET = handleAuth({ returnPathname: "/connect" });
