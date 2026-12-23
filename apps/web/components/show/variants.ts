import type { ComponentType } from "react";
import type { Opening } from "@/components/wall/engine";
import type { SceneProps } from "./kit";

export { FIRST_MIX, SLIDES, mixFor, type Mix, type Pick, type SlideId } from "@/lib/mix";

/** Everything one take of a slide knows about itself. X is what that slide needs beyond SceneProps. */
export interface Take<X = {}> {
  /** Colour of the lids that close on the scene before. */
  color: (ctx: SceneProps & X) => string;
  ink: (ctx: SceneProps & X) => string;
  /** Seconds before moving on. The finale stays. */
  hold: (ctx: SceneProps & X) => number;
  /** The scene in words, for screen readers. Null when its own markup has to be reachable. */
  said: (ctx: SceneProps & X) => string | null;
  View: ComponentType<SceneProps & X>;
}

export type Takes<X = {}> = readonly [Take<X>, Take<X>, Take<X>];

/** What a poster was wearing when it handed its character over, if one did. */
export interface TitleExtra {
  landed: Opening | null;
}
