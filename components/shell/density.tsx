"use client";

import * as React from "react";
import { usePersistentState } from "@/lib/use-persistent-state";

type Density = "comfortable" | "compact";

const isDensity = (v: string): v is Density => v === "comfortable" || v === "compact";

const Ctx = React.createContext<{ density: Density; setDensity: (d: Density) => void }>({
  density: "comfortable",
  setDensity: () => {},
});

export const useDensity = () => React.useContext(Ctx);

/**
 * One token, respected by every table, list and control.
 * Written to <html data-density> so CSS picks it up without a render cascade.
 */
export function DensityProvider({ children }: { children: React.ReactNode }) {
  const [density, setDensity] = usePersistentState<Density>("helix-density", "comfortable", isDensity);

  // Writing an attribute is a side effect on the document, not React state,
  // so this effect sets no state and costs no extra render.
  React.useEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);

  const value = React.useMemo(() => ({ density, setDensity }), [density, setDensity]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
