import { NextResponse, type NextRequest } from "next/server";

import { DESK_KEY_HEADER } from "@/lib/desk-key";
import { carriesSecret, moduleGate } from "@/lib/sp-module-gate";

/** `npm run cache:clear` expires the caches from outside a browser, with the Desk Key the route checks itself. */
function isCacheClear(request: Request, path: string): boolean {
  return path === "/api/admin/revalidate" && request.method === "POST" && carriesSecret(request, process.env.DESK_WRITE_KEY, [DESK_KEY_HEADER]);
}

/**
 * SP Workstation module gate (owner decision, 6 Dec 2026): this app opens only inside the signed-in Workstation, which
 * opens it as "hedging-sheet". Off until SP_MODULE_GATE_SECRET is set; see lib/sp-module-gate.ts.
 */
export async function proxy(request: NextRequest) {
  return (
    (await moduleGate(request, { secret: process.env.SP_MODULE_GATE_SECRET, moduleId: "hedging-sheet", allow: isCacheClear })) ??
    NextResponse.next()
  );
}

export const config = {
  // Every route but Next build files, the image optimizer, Vercel's scripts, and image and font files.
  matcher: ["/((?!_next/static|_next/image|_vercel|favicon\\.ico|.*\\.(?:png|jpe?g|gif|svg|ico|webp|avif|bmp|woff2?|ttf|otf|eot)$).*)"],
};
