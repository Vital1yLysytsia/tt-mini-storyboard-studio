import type { Character, ShotDraft } from "../shared/types.ts";

const STYLE = "simple hand-drawn storyboard illustration, clean ink outlines, flat muted colors, soft shading, very little background detail";

export function picturePrompt(shot: ShotDraft, characters: Character[]): string {
  const people = shot.characters.flatMap((id) => characters.find((character) => character.id === id) ?? []);
  const outfit = ({ id, outfit }: Character) => shot.outfits.find((other) => other.character === id)?.outfit ?? outfit;
  const speaker = characters.find(({ id }) => id === shot.line?.speaker);
  return [
    `Storyboard frame, vertical 9:16. Style: ${STYLE}.`,
    "",
    `Framing: ${shot.framing}`,
    `Place and light: ${shot.setting}`,
    `Action: ${shot.action}`,
    ...people.map((person) => `${person.name}: ${person.look}. Wears: ${outfit(person)}.`),
    ...(shot.extras.length ? [`Also in frame: ${shot.extras.join(", ")}`] : []),
    // Самої репліки не даємо: модель намалювала б її текстом на картинці.
    ...(speaker ? [`${speaker.name} is speaking.`] : []),
    "",
    "One single picture. Do not add people or notable objects that are not described. No text, captions, speech bubbles, borders or split panels.",
  ].join("\n");
}
