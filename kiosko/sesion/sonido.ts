// El sonido, por HDMI: también si la TV se enciende después. Unos auriculares Bluetooth mandan más.
import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

type Port = {
  name: string;
  type: string;
  availability: string;
  priority?: number;
};
type Sink = { name: string; active_port: string | null; ports: Port[] };
type Profile = { priority: number; available: boolean; sinks: number };
type Card = {
  name: string;
  active_profile: string;
  profiles: Record<string, Profile>;
  ports: Record<
    string,
    { type: string; availability: string; profiles: string[] }
  >;
};
const hdmi = (p?: { type?: string; name?: string }, name = "") =>
  p?.type === "HDMI" || /hdmi|displayport/i.test(p?.name || name);
const off = (s?: string) => s === "not available";

// Qué salida toca: la HDMI con la TV encendida, o ninguna si ya está bien.
export function output(sinks: Sink[], current: string) {
  if (current.startsWith("bluez_")) return;
  const port = (s: Sink) =>
      s.ports.find((p) => p.name === s.active_port) || s.ports[0],
    good = sinks.filter((s) => {
      const p = port(s);
      return hdmi(p, s.name) && !off(p?.availability);
    });
  // «available» es una TV confirmada; «unknown», una que no lo dice.
  good.sort(
    (a, b) =>
      +(port(b)?.availability === "available") -
      +(port(a)?.availability === "available"),
  );
  if (!good.length || good.some((s) => s.name === current)) return;
  return good[0].name;
}
// Hay tarjetas que solo sacan HDMI con otro perfil.
export function profile(card: Card) {
  const ports = Object.entries(card.ports)
      .filter(([name, p]) => hdmi(p, name) && p.availability === "available")
      .map(([, p]) => p.profiles),
    fits = (name: string) => ports.some((list) => list.includes(name));
  if (!ports.length || fits(card.active_profile)) return;
  return Object.entries(card.profiles)
    .filter(([name, p]) => p.available && p.sinks > 0 && fits(name))
    .sort((a, b) => b[1].priority - a[1].priority)[0]?.[0];
}

const env = { ...process.env, LC_ALL: "C.UTF-8" };
const pactl = async (...args: string[]) =>
  (await promisify(execFile)("pactl", args, { env, timeout: 5000 })).stdout;
async function settle() {
  for (const card of JSON.parse(await pactl("-f", "json", "list", "cards"))) {
    const to = profile(card);
    if (to) await pactl("set-card-profile", card.name, to);
  }
  const to = output(
    JSON.parse(await pactl("-f", "json", "list", "sinks")),
    (await pactl("get-default-sink")).trim(),
  );
  if (!to) return;
  await pactl("set-default-sink", to);
  console.log("Sonido por", to);
}
if (import.meta.main) {
  let timer: NodeJS.Timeout | undefined;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => void settle().catch((e) => console.error("Sonido", e.message)),
      400,
    );
  };
  soon();
  const watch = spawn("pactl", ["subscribe"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  createInterface({ input: watch.stdout }).on("line", (line) => {
    if (/ on (card|sink|server) /.test(line)) soon();
  });
  // Si PipeWire se reinicia, systemd vuelve a empezar.
  watch.on("exit", () => process.exit(1));
}
