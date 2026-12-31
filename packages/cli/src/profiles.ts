import type { Profile } from "@typslate/core";
import { styles } from "@typslate/styles";

export function findProfile(
  name: string,
  profiles: readonly Profile[] = styles,
): Profile {
  const profile = profiles.find((candidate) => candidate.name === name);
  if (!profile) {
    const known = profiles.map((candidate) => candidate.name).join(", ");
    throw new Error(`Unknown style "${name}". Known styles: ${known}`);
  }
  return profile;
}
