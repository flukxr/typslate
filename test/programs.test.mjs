import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import test from "node:test";
import { installedPrograms } from "../packages/cli/dist/programs.js";

test("the command finds the programs it is installed with", async () => {
  const { executable, layoutExecutable } = installedPrograms();
  await access(executable);
  await access(layoutExecutable);
});
