import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { networkInterfaces } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
// Node concede 250 ms a cada intento de conexión. En redes lentas eso falla con ETIMEDOUT.
setDefaultAutoSelectFamilyAttemptTimeout(3000);
const unreachable =
  /^(ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|UND_ERR)/;
const offline = (e: any) =>
  unreachable.test(e?.code || "") ||
  unreachable.test(e?.cause?.code || "") ||
  e?.message === "fetch failed";
// Interfaces de máquinas virtuales, contenedores y VPN: no indican que haya conexión.
export const virtual =
  /^(virbr|docker|podman|br-|veth|vmnet|vboxnet|tailscale|tun|tap|wg|zt|vEthernet|VirtualBox|VMware)/;
export const addresses = () =>
  Object.entries(networkInterfaces())
    .filter(([name]) => !virtual.test(name))
    .flatMap(([, list]) => list || [])
    .filter((a) => !a.internal && !a.address.startsWith("fe80"));
export class Offline extends Error {
  constructor() {
    super("Sin conexión a internet");
  }
}
let connected = true,
  checked = 0,
  probing: Promise<boolean> | undefined;
export const online = () => connected;
// Cualquier respuesta vale: solo interesa saber si se llega a los servicios que usa MEGU.
const reach = (url: string) =>
  fetch(url, {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(6000),
  }).then((r) => void r.body?.cancel().catch(() => {}));
export function probe() {
  return (probing ??= (async () => {
    let now = false;
    // Un fallo suelto no es quedarse sin conexión: hacen falta tres seguidos para avisar.
    for (let left = connected ? 3 : 1; left && addresses().length; left--)
      try {
        await Promise.any(
          ["https://graphql.anilist.co/", "https://jkanime.net/"].map(reach),
        );
        now = true;
        break;
      } catch {
        if (left > 1) await delay(1000);
      }
    if (now !== connected)
      console.log(now ? "Conexión recuperada" : "Modo sin conexión");
    connected = now;
    checked = Date.now();
    return now;
    // Se suelta aparte: sin red termina al momento, antes de que «probing» se asigne.
  })().finally(() => (probing = undefined)));
}
// Sin conexión se comprueba a menudo para volver pronto; con conexión, solo si alguien mira.
export function watchNetwork(active: () => boolean) {
  void probe();
  setInterval(() => {
    const age = Date.now() - checked;
    if (connected ? !addresses().length || (active() && age > 45000) : true)
      void probe();
  }, 4000).unref();
}
export async function get(url: string, init: RequestInit = {}) {
  if (!connected) throw new Offline();
  try {
    return await fetch(url, init);
  } catch (e) {
    if (!offline(e) || init.signal?.aborted) {
      if ((e as Error)?.name === "TimeoutError") void probe();
      throw e;
    }
    await delay(400);
    try {
      return await fetch(url, init);
    } catch (again) {
      if (offline(again) && !(await probe())) throw new Offline();
      throw again;
    }
  }
}
// Traduce fallos técnicos. Los Error lanzados por MEGU ya traen un mensaje para la persona.
export function explain(e: any): { status: number; message: string } {
  if (e instanceof Offline) return { status: 503, message: e.message };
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
