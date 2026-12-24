import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
// Node concede 250 ms a cada intento de conexión. En redes lentas eso falla con ETIMEDOUT.
setDefaultAutoSelectFamilyAttemptTimeout(3000);
const unreachable =
  /^(ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|UND_ERR)/;
const offline = (e: any) =>
  unreachable.test(e?.code || "") ||
  unreachable.test(e?.cause?.code || "") ||
  e?.message === "fetch failed";
export async function get(url: string, init: RequestInit = {}) {
  try {
    return await fetch(url, init);
  } catch (e) {
    if (!offline(e) || init.signal?.aborted) throw e;
    await delay(400);
    return fetch(url, init);
  }
}
// Traduce fallos técnicos. Los Error lanzados por MEGU ya traen un mensaje para la persona.
export function explain(e: any): { status: number; message: string } {
  if (offline(e))
    return { status: 502, message: "Sin conexión con el servicio externo" };
  if (e?.name === "TimeoutError")
    return { status: 504, message: "El servicio externo tardó demasiado" };
  if (e?.name === "AbortError")
    return { status: 499, message: "Operación cancelada" };
  if (e?.cmd)
    return { status: 500, message: "No se pudo procesar el archivo de vídeo" };
  if (e?.statusCode >= 400 && e.statusCode < 500)
    return { status: e.statusCode, message: e.message };
  if (
    !(e instanceof Error) ||
    e.name !== "Error" ||
    typeof (e as any).code === "string"
  )
    return { status: 500, message: "Error interno de MEGU" };
  return { status: 400, message: e.message };
}
