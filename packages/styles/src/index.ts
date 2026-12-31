import type { Profile } from "@typslate/core";
import { gost732Profile } from "./gost-7.32/index.js";
import { gostR7011Profile } from "./gost-r-7.0.11/index.js";
import { koelnGeschichteProfile } from "./koeln-geschichte.js";
import { vkrProfile } from "./vkr/index.js";

export { gost732Profile, gostR7011Profile, koelnGeschichteProfile, vkrProfile };

/** The styles that come with typslate. */
export const styles: readonly Profile[] = [
  vkrProfile,
  gost732Profile,
  gostR7011Profile,
  koelnGeschichteProfile,
];
