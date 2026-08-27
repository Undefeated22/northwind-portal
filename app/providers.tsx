"use client";

import { ThemeProvider } from "next-themes";
import { DensityProvider } from "@/components/shell/density";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <DensityProvider>{children}</DensityProvider>
    </ThemeProvider>
  );
}
