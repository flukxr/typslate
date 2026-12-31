/**
 * Prints what CHANGELOG.md says of the version a tag names, once every package
 * is found to have that version: node scripts/release-notes.mjs v0.1.0
 */
import { readFile, readdir } from "node:fs/promises";

const [, version] =
  /^v(\d+\.\d+\.\d+(?:-beta\.\d+)?)$/.exec(process.argv[2] ?? "") ?? [];
if (!version) throw new Error(`not a tag of a release: ${process.argv[2]}`);

const root = new URL("../", import.meta.url);
for (const directory of await readdir(new URL("packages/", root))) {
  const file = new URL(`packages/${directory}/package.json`, root);
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const own = Object.entries(manifest.dependencies).filter(([name]) =>
    name.startsWith("@typslate/"),
  );
  for (const [name, has] of [[manifest.name, manifest.version], ...own])
    if (has !== version)
      throw new Error(`${directory}: ${name} is ${has}, not ${version}`);
}

const changelog = await readFile(new URL("CHANGELOG.md", root), "utf8");
const [, section] = changelog.split(`\n## [${version}]`);
if (!section) throw new Error(`CHANGELOG.md does not tell of ${version}`);
console.log(
  section
    .slice(section.indexOf("\n"))
    .split(/\n(?=## \[|\[[^\]]+\]: )/)[0]
    .trim(),
);
