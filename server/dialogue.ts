import type { Character, ShotDraft } from "../shared/types.ts";
import type { Issue } from "./checks.ts";

type Token = { raw: string; word: string };
type Speech = { speaker: string; name: string; text: string; tokens: Token[]; required: number };

/** Слова для порівняння: без регістру, лапок, розділових знаків і ремарок у дужках. */
function tokenize(text: string): Token[] {
  return text
    .replace(/\([^)]*\)/g, " ")
    .split(/[\s\-–—]+|\.{2,}|…/)
    .map((raw) => ({ raw, word: raw.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") }))
    .filter((token) => token.word);
}

/** Репліки зі сценарію: «ІМ'Я: текст» до порожнього рядка або до наступного імені. */
export function readDialogue(scene: string, characters: Character[]): Speech[] {
  const lines = scene.replace(/\r\n?/g, "\n").trim().split("\n");
  // Після копіювання з PDF порожні рядки зникають, і не видно, де репліка переходить в опис дії.
  // Тоді обов'язковий лише перший рядок репліки, решту приймаємо, скільки збіглося.
  const hasBlankLines = lines.some((line) => !line.trim());

  const found: { character: Character; lines: string[] }[] = [];
  let current: { character: Character; lines: string[] } | null = null;
  for (const line of lines) {
    const cue = /^\s*([^:]{1,60}):\s*(.*)$/.exec(line);
    const name = cue?.[1]?.replace(/\([^)]*\)/g, "").trim() ?? "";
    const character = characters.find((c) => [c.name, c.id].some((known) => known.toLowerCase() === name.toLowerCase()));
    if (cue && character) {
      current = { character, lines: [cue[2] ?? ""] };
      found.push(current);
    } else if (!line.trim() || (name && name === name.toUpperCase() && /\p{Lu}/u.test(name))) {
      // Порожній рядок або репліка когось поза списком: її AI описує в дії.
      current = null;
    } else {
      current?.lines.push(line.trim());
    }
  }

  return found.map(({ character, lines }) => {
    const tokens = tokenize(lines.join(" "));
    const required = hasBlankLines ? tokens.length : tokenize(lines[0] ?? "").length;
    return { speaker: character.id, name: character.name, text: lines.join(" ").trim(), tokens, required };
  });
}

/** Наша додаткова перевірка: AI любить скорочувати репліки, щоб вони вмістилися. */
export function checkDialogue(shots: Pick<ShotDraft, "n" | "line">[], scene: string, characters: Character[]): Issue[] {
  const speeches = readDialogue(scene, characters);
  // Сцена без реплік або записана інакше: порівнювати немає з чим.
  if (speeches.length === 0) return [];

  const said = shots.flatMap(({ n, line }) => (line ? tokenize(line.text).map((t) => ({ ...t, shot: n, speaker: line.speaker })) : []));
  const matchesAt = (at: number, speech: Speech) => {
    let count = 0;
    while (count < speech.tokens.length) {
      const token = said[at + count];
      if (token?.word !== speech.tokens[count]?.word || token?.speaker !== speech.speaker) break;
      count++;
    }
    return count;
  };

  const issues: Issue[] = [];
  let at = 0;
  speeches.forEach((speech, i) => {
    const matched = matchesAt(at, speech);
    if (matched >= speech.required) {
      at += matched;
      return;
    }
    const expected = quote(speech.tokens.slice(matched));
    const actual = said[at + matched];
    issues.push({
      shot: matched > 0 ? (said[at + matched - 1]?.shot ?? null) : null,
      message: `AI загубив або змінив слова в репліці ${speech.name}.`,
      quote: expected,
      fix:
        `Dialogue was lost or altered. ${speech.name}'s speech in the script is: "${speech.text}". ` +
        `${matched > 0 ? `Its first ${matched} words are right, then` : "It"} must continue with "${expected}", ` +
        `but your shots have ${actual ? `"${quote(said.slice(at + matched))}" (shot ${actual.shot}, speaker ${actual.speaker})` : "nothing more"}. ` +
        "Copy the speech word for word and add shots if it does not fit.",
    });
    // Шукаємо початок наступної репліки, щоб одразу перевірити й її.
    const next = speeches[i + 1];
    at += matched;
    if (!next) return;
    const probe = Math.min(3, next.tokens.length);
    const found = said.findIndex((_, index) => index >= at && matchesAt(index, next) >= probe);
    if (found >= 0) at = found;
  });

  const extra = said[at];
  if (issues.length === 0 && extra) {
    const text = quote(said.slice(at));
    issues.push({
      shot: extra.shot,
      message: "AI додав репліку, якої немає у сцені.",
      quote: text,
      fix: `"${text}" is not dialogue from the script at this point. Remove invented or repeated lines.`,
    });
  }
  return issues;
}

const quote = (tokens: Token[]) =>
  tokens.slice(0, 12).map((token) => token.raw).join(" ") + (tokens.length > 12 ? "…" : "");
