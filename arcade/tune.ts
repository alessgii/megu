// «Korobéiniki», canción popular rusa del siglo XIX, en arreglo propio para dos voces.
import { speaker } from "./kit";
// Nota y duración en corcheas; «-» es silencio.
const lead =
  "E5 2 B4 1 C5 1 D5 2 C5 1 B4 1 A4 2 A4 1 C5 1 E5 2 D5 1 C5 1 B4 3 C5 1 D5 2 E5 2 C5 2 A4 2 A4 2 - 2 " +
  "- 1 D5 2 F5 1 A5 2 G5 1 F5 1 E5 3 C5 1 E5 2 D5 1 C5 1 B4 2 B4 1 C5 1 D5 2 E5 2 C5 2 A4 2 A4 2 - 2";
const slow =
  "E4 4 C4 4 D4 4 B3 4 C4 4 A3 4 G#3 4 B3 2 - 2 E4 4 C4 4 D4 4 B3 4 C4 2 E4 2 A4 4 G#4 6 - 2";
const bass = ["E", "A", "G#", "A", "D", "C", "E", "A"],
  bridge = ["A", "E", "A", "E", "A", "E", "A", "E"];
const steps: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  "G#": 8,
  A: 9,
  B: 11,
};
const pitch = (n: string) =>
  440 * 2 ** ((steps[n.slice(0, -1)] + Number(n.at(-1)) * 12 - 57) / 12);
type Note = { at: number; long: number; hz: number; low: boolean };
export function score() {
  const list: Note[] = [];
  let at = 0;
  const sing = (line: string, roots: string[]) => {
    const from = at,
      parts = line.split(" ");
    for (let i = 0; i < parts.length; i += 2) {
      const long = Number(parts[i + 1]);
      if (parts[i] !== "-")
        list.push({ at, long, hz: pitch(parts[i]), low: false });
      at += long;
    }
    roots.forEach((r, bar) => {
      for (let n = 0; n < 8; n++)
        list.push({
          at: from + bar * 8 + n,
          long: 0.8,
          hz: pitch(r + (n % 2 ? 3 : 2)),
          low: true,
        });
    });
  };
  sing(lead, bass);
  sing(lead, bass);
  sing(slow, bridge);
  return { list: list.sort((a, b) => a.at - b.at), length: at };
}
export function music() {
  const { list, length } = score(),
    beat = 0.2;
  let timer = 0,
    next = 0,
    index = 0,
    turn = 0;
  const feed = () => {
    const audio = speaker();
    // En silencio la canción sigue contando, para retomarla en su sitio.
    const now = audio?.currentTime ?? 0;
    if (!audio) return;
    if (!next || next + (turn * length + list[index].at) * beat < now - 0.3)
      next = now + 0.06 - (turn * length + list[index].at) * beat;
    for (;;) {
      const n = list[index],
        at = next + (turn * length + n.at) * beat;
      if (at > now + 0.25) return;
      const tone = audio.createOscillator(),
        level = audio.createGain(),
        end = at + n.long * beat * 0.9;
      tone.type = n.low ? "triangle" : "square";
      tone.frequency.value = n.hz;
      level.gain.setValueAtTime(n.low ? 0.05 : 0.016, at);
      level.gain.setValueAtTime(n.low ? 0.05 : 0.016, end - 0.03);
      level.gain.linearRampToValueAtTime(0, end);
      tone.connect(level).connect(audio.destination);
      tone.start(at);
      tone.stop(end + 0.01);
      if (++index === list.length) {
        index = 0;
        turn++;
      }
    }
  };
  return {
    play() {
      if (timer) return;
      next = 0;
      timer = window.setInterval(feed, 90);
      feed();
    },
    pause() {
      clearInterval(timer);
      timer = 0;
    },
    rewind() {
      index = turn = next = 0;
    },
  };
}
