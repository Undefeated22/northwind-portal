import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE } from "@/config/site";
import { BRAND } from "@/config/brand";

export const alt = `${SITE.name} — ${SITE.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * The link preview for every public page.
 *
 * The prototype notice is ON the image, not only in the page it links to — a
 * preview card travels on its own, and one that reads as a real broker's is the
 * exact claim this site refuses to make anywhere else.
 *
 * Satori reads WOFF but not the variable WOFF2 the site uses, so the card is set
 * in the static Plex Sans Bold that the same self-hosted package ships.
 */
export default async function OpenGraphImage() {
  const bold = await readFile(
    join(process.cwd(), "node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff"),
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          padding: "72px 80px", color: "#E8ECF3", fontFamily: "Plex",
          background: "#0A0D13", borderTop: "8px solid #2F62E8",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64, height: 64, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center",
              background: "#2F62E8",
            }}
          >
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4"
                 strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 17.5 L9 11 L13 15 L21 5.5" />
              <path d="M3 21.5 L9 15 L13 19 L21 9.5" opacity=".45" />
            </svg>
          </div>
          <span style={{ fontSize: 34, letterSpacing: -0.5 }}>{BRAND.short}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <span style={{ fontSize: 84, lineHeight: 1, letterSpacing: -3 }}>
            Markets, without the theatre
          </span>
          <span style={{ fontSize: 30, lineHeight: 1.35, color: "#A3ACBD", maxWidth: 900 }}>
            Real costs up front. Risk shown beside return. One platform, every screen.
          </span>
        </div>

        <div
          style={{
            display: "flex", alignSelf: "flex-start", fontSize: 22, padding: "8px 16px", borderRadius: 6,
            color: "#A3ACBD", border: "1px solid #1E2430",
          }}
        >
          Multi-asset trading platform
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Plex", data: bold, weight: 700, style: "normal" }] },
  );
}
