import type { Profile } from "@typslate/core";
import { formatThesis } from "../shared/thesis.js";
import { VKR } from "./rules.js";

/** Bachelor's thesis (ВКР) by a university's guide of 2023. */
export const vkrProfile: Profile = {
  name: "vkr",
  description:
    "Bachelor theses in Russian (ВКР), by a university's guide of 2023",
  transforms: [(document, { journal }) => formatThesis(VKR, document, journal)],
};
