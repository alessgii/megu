import { mkdtempSync, rmSync } from "node:fs";

const made: string[] = [];
process.on("exit", () => {
  for (const dir of made)
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {}
});
// Si se interrumpe la prueba, también se limpia.
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => process.exit(1));

// Carpeta temporal que desaparece al terminar: /tmp suele vivir en memoria.
export function temporary(name: string) {
  const dir = mkdtempSync("/tmp/megu-" + name + "-");
  made.push(dir);
  return dir;
}
