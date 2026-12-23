import { ImageResponse } from "next/og";
import { AGENT, CAST } from "@/lib/cast";
import { OgLine, OgStar, ogFonts } from "@/lib/og";

export const alt = "AgentRecap. Your agents saw everything.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CROWD = ["three_am_goblin", "token_incinerator", "middle_manager", "poly_agentic_cheater", "agi_insurance_buyer", "toxic_tech_lead"];

export default async function Image() {
  const crowd = CROWD.map((id) => CAST.find((m) => m.id === id)!);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: "#ffffff", color: "#17110f" }}>
        <OgStar member={AGENT} size={200} look={[0, 0.5]} style={{ left: 500, top: 40 }} />
        <div style={{ position: "absolute", left: 80, top: 176, width: 1040, display: "flex", flexDirection: "column", alignItems: "center", gap: 30, background: "#ffffff", paddingTop: 12 }}>
          <OgLine text="Your agents" width={800} height={78} />
          <OgLine text="saw everything." width={1040} height={78} />
        </div>
        {crowd.map((member, i) => (
          <OgStar key={member.id} member={member} size={246} look={[(2.5 - i) / 3, -0.8]} style={{ left: 6 + i * 189, top: 428 + (i % 2) * 22 }} />
        ))}
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
