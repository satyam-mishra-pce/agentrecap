import { Actor } from "@/components/Actor";
import { Go } from "@/components/stage/Stage";
import { castFor } from "@/lib/cast";

export default function NotFound() {
  return (
    <main className="waiting waiting--lost">
      <div className="waiting__agent">
        <Actor member={castFor("ghost_in_machine")} />
      </div>
      <h1 className="line">Nobody here saw anything.</h1>
      <Go href="/" color="#ffffff" className="key key--big">
        Back to the wall
      </Go>
    </main>
  );
}
