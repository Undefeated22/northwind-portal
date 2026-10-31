"use client";

import { Fault } from "@/components/ui/fault";

/** Any segment outside the portal. `retry` re-fetches the failed segment. */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <Fault full digest={error.digest} retry={retry} />;
}
