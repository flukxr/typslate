import type { Profile } from "@typslate/core";
import { formatThesis } from "../shared/thesis.js";
import { GOST_7_32 } from "./rules.js";

/** Research report (отчет о НИР) by ГОСТ 7.32-2017. */
export const gost732Profile: Profile = {
  name: "gost-7.32",
  description: "Research reports in Russian, ГОСТ 7.32-2017",
  transforms: [
    (document, { journal }) => formatThesis(GOST_7_32, document, journal),
  ],
};
