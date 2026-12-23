import { AGENT } from "@/lib/cast";
import { REPO_URL, getStars } from "@/lib/github";
import { Actor } from "./Actor";
import { Go } from "./stage/Stage";

const PH_POST_ID = process.env.NEXT_PUBLIC_PRODUCT_HUNT_POST_ID;
const PH_URL = process.env.NEXT_PUBLIC_PRODUCT_HUNT_URL || "https://www.producthunt.com/search?q=agentrecap";

export async function Header({ at }: { at: "home" | "leaderboard" }) {
  const stars = await getStars();
  return (
    <header className="bar">
      <nav className="bar__side">
        <Go href="/" color="#ffffff" className="mark" aria-label="AgentRecap, home">
          <Actor member={AGENT} />
        </Go>
        <Go href="/leaderboard" color="#ffd21f" className="pill" aria-current={at === "leaderboard" ? "page" : undefined}>
          Leaderboard
        </Go>
      </nav>
      <div className="bar__side">
        <a className="hunt" href={PH_URL} target="_blank" rel="noopener">
          {PH_POST_ID ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=${PH_POST_ID}&theme=light`}
              alt="AgentRecap on Product Hunt"
              width={250}
              height={54}
            />
          ) : (
            <span className="hunt__stub">
              <svg viewBox="0 0 40 40" width="28" height="28" aria-hidden="true">
                <circle cx="20" cy="20" r="20" fill="#ff6154" />
                <path fill="#fff" d="M22.7 20H17v-6h5.7a3 3 0 0 1 0 6m0-10H13v20h4v-6h5.7a7 7 0 0 0 0-14" />
              </svg>
              Find us on Product Hunt
            </span>
          )}
        </a>
        <a className="pill pill--ink" href={REPO_URL} target="_blank" rel="noopener" aria-label={stars ? `GitHub, ${stars} stars` : "Star on GitHub"}>
          <svg viewBox="0 0 16 16" width="19" height="19" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.49c-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0"
            />
          </svg>
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" className="pill__star">
            <path fill="currentColor" d="M8 .8l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.2l-4.5 2.4.9-5L.8 6.1l5-.7Z" />
          </svg>
          <span>{stars ? new Intl.NumberFormat("en", { notation: "compact" }).format(stars) : "Star"}</span>
        </a>
      </div>
    </header>
  );
}
