import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Plinth — Architecture Community and Project Marketplace in Bangladesh";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
          background: "linear-gradient(135deg, #161616 0%, #1E1E1E 60%, #26231E 100%)",
          color: "#F5F2EB",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              fontSize: "24px",
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: "#D4B475",
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: "14px",
                height: "14px",
                backgroundColor: "#D4B475",
                borderRadius: "2px",
              }}
            />
            PLINTH
          </div>
          <div
            style={{
              fontSize: "20px",
              color: "#A8A29E",
              border: "1px solid #3A3832",
              padding: "8px 18px",
              borderRadius: "999px",
            }}
          >
            plinthbd.com
          </div>
        </div>

        {/* Main headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "22px", maxWidth: "920px" }}>
          <div
            style={{
              fontSize: "58px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: "#FAF8F3",
            }}
          >
            Architecture Community &amp; Project Marketplace in Bangladesh.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#B8B2A6",
            }}
          >
            Verified architects, interior designers, and studios in Bangladesh — with portfolios, services, and escrow protection.
          </div>
        </div>

        {/* Bottom pillars */}
        <div
          style={{
            display: "flex",
            gap: "36px",
            borderTop: "1px solid #33302A",
            paddingTop: "28px",
            fontSize: "20px",
            color: "#D4B475",
          }}
        >
          <span>Verified Talent</span>
          <span style={{ color: "#57534E" }}>•</span>
          <span>Architecture &amp; 3D Services</span>
          <span style={{ color: "#57534E" }}>•</span>
          <span>Escrow-Protected Deals</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
