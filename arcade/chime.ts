// Lo que suena al llegar, sentarse o irse un mando. También fuera del arcade.
import { speaker } from "./kit";

type Note = [hz: number, to: number, at: number, long: number, loud: number];
const songs = {
  // Un interrogante, un sí y un adiós.
  join: [
    [294, 440, 0, 0.16, 0.11],
    [659, 659, 0.12, 0.42, 0.07],
  ],
  sit: [
    [440, 440, 0, 0.12, 0.09],
    [659, 659, 0.09, 0.14, 0.09],
    [988, 988, 0.18, 0.6, 0.08],
  ],
  gone: [
    [659, 622, 0, 0.16, 0.08],
    [392, 247, 0.13, 0.42, 0.1],
  ],
} satisfies Record<string, Note[]>;

export async function chime(what: keyof typeof songs, player = 0) {
  const audio = speaker();
  if (!audio) return;
  // Sin permiso para sonar todavía, no se deja nada pendiente para más tarde.
  if (audio.state !== "running")
    await Promise.race([
      audio.resume().catch(() => {}),
      new Promise((r) => setTimeout(r, 250)),
    ]);
  if (audio.state !== "running") return;
  // Cada jugador suena un poco más agudo que el anterior.
  const up = 2 ** ((player * 2) / 12),
    now = audio.currentTime + 0.01;
  for (const [hz, to, at, long, loud] of songs[what] as Note[])
    // Un tono limpio y su brillo, que se apaga antes.
    for (const [times, share] of [
      [1, 1],
      [3, 0.16],
    ]) {
      const tone = audio.createOscillator(),
        level = audio.createGain(),
        end = now + at + long * (times === 1 ? 1 : 0.4);
      tone.type = "sine";
      tone.frequency.setValueAtTime(hz * up * times, now + at);
      tone.frequency.exponentialRampToValueAtTime(to * up * times, end);
      level.gain.setValueAtTime(0.0001, now + at);
      level.gain.linearRampToValueAtTime(loud * share, now + at + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0001, end);
      tone.connect(level).connect(audio.destination);
      tone.start(now + at);
      tone.stop(end + 0.02);
    }
}
