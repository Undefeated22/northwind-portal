import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The home-screen icon: the brand tile, full bleed (iOS rounds the corners itself). */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
          background: "#2F62E8",
        }}
      >
        <svg width="112" height="112" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4"
             strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 17.5 L9 11 L13 15 L21 5.5" />
          <path d="M3 21.5 L9 15 L13 19 L21 9.5" opacity=".45" />
        </svg>
      </div>
    ),
    size,
  );
}
