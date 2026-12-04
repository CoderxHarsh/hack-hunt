import { ImageResponse } from "next/og";

// The share card for every page: the site's dark ground, the lime mark and the promise in one line.
export const alt = "HackHunt: every hackathon you can still get into";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          padding: "72px 80px", background: "#0f0f0f", color: "#ffffff", fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: "#dafa9c", display: "flex", alignItems: "center", justifyContent: "center", color: "#0f0f0f", fontSize: 40, fontWeight: 700 }}>
            H
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>HackHunt</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 92, fontWeight: 700, lineHeight: 1, letterSpacing: -4 }}>
          <div>Every hackathon</div>
          <div>you can still</div>
          <div style={{ color: "#dafa9c" }}>get into.</div>
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#d6d6d6" }}>
          Devpost · MLH · Devfolio · Unstop · HackerEarth · Hack2skill · company sites
        </div>
      </div>
    ),
    size,
  );
}
