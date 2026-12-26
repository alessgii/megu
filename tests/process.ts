import type { ChildProcess, ChildProcessByStdio } from "node:child_process";
import { once } from "node:events";
import type { Readable } from "node:stream";

// El arranque imprime esta línea solo después de abrir su propio puerto.
export async function waitForMegu(
  child: ChildProcessByStdio<null, Readable, Readable | null>,
) {
  try {
    await new Promise<void>((resolve, reject) => {
      let output = "";
      const cleanup = () => {
        clearTimeout(timer);
        child.stdout.off("data", read);
        child.off("error", failed);
        child.off("exit", exited);
      };
      const failed = (error: Error) => {
        cleanup();
        reject(error);
      };
      const exited = (code: number | null, signal: NodeJS.Signals | null) =>
        failed(
          Error(
            "El servidor de prueba salió antes de arrancar (" +
              (code ?? signal) +
              "). " +
              output.trim(),
          ),
        );
      const read = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-4096);
        if (!/^Megu http:\/\/127\.0\.0\.1:\d+\s*$/m.test(output)) return;
        cleanup();
        resolve();
      };
      const timer = setTimeout(
        () =>
          failed(
            Error(
              "El servidor de prueba no anunció su arranque. " + output.trim(),
            ),
          ),
        15000,
      );
      child.once("error", failed);
      child.once("exit", exited);
      child.stdout.on("data", read);
      if (child.exitCode !== null || child.signalCode !== null)
        exited(child.exitCode, child.signalCode);
    });
  } catch (error) {
    child.kill();
    throw error;
  }
}

export async function stopMegu(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit", { signal: AbortSignal.timeout(5000) });
  child.kill();
  await exited;
}
