"use client";

import * as React from "react";
import type { CurrentUser } from "./dal";

/**
 * The signed-in user, established once on the server and handed down.
 * Client components read from here instead of fetching, so there is exactly one
 * source of truth per request.
 */
const Ctx = React.createContext<CurrentUser | null>(null);

export function UserProvider({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  return <Ctx.Provider value={user}>{children}</Ctx.Provider>;
}

export function useUser(): CurrentUser {
  const user = React.useContext(Ctx);
  if (!user) throw new Error("useUser must be used inside the portal layout");
  return user;
}
