import { ImageResponse } from "next/og";
import { AGENT } from "@/lib/cast";
import { OgStar } from "@/lib/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: "#ffd21f" }}>
        <OgStar member={AGENT} size={196} look={[0.3, -0.2]} style={{ left: -8, top: 2 }} />
      </div>
    ),
    size,
  );
}
