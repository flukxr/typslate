import type { Profile } from "@typslate/core";
import { formatThesis } from "../shared/thesis.js";
import { GOST_R_7_0_11 } from "./rules.js";

/** Dissertation (диссертация) by ГОСТ Р 7.0.11-2011. */
export const gostR7011Profile: Profile = {
  name: "gost-r-7.0.11",
  description: "Dissertations in Russian, ГОСТ Р 7.0.11-2011",
  transforms: [
    (document, { journal }) => formatThesis(GOST_R_7_0_11, document, journal),
  ],
};
