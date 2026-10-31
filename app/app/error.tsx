"use client";

import { Fault } from "@/components/ui/fault";

/**
 * Inside the portal the boundary sits below the shell layout, so the rail, top
 * bar and tab bar stay usable — a failed page is not a failed session.
 */
export default function PortalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <Fault digest={error.digest} retry={retry} />;
}
