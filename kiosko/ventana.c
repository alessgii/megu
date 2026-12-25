// Solo para kiosko/probar: F11 pone y quita la pantalla completa de la ventana de labwc.
// wlroots no la pide nunca, así que se añade al vuelo, sin tocar labwc. En el mini PC no se usa.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

struct wl_proxy;
struct wl_interface;
extern const char *wl_proxy_get_class(struct wl_proxy *);
extern uint32_t wl_proxy_get_version(struct wl_proxy *);
extern struct wl_proxy *wl_proxy_marshal_flags(struct wl_proxy *, uint32_t,
    const struct wl_interface *, uint32_t, uint32_t, ...);

// Del protocolo: números de orden en xdg_toplevel y en los avisos de wl_keyboard.
enum { SET_FULLSCREEN = 11, UNSET_FULLSCREEN = 12, KEY = 3, EVENTS = 6, F11 = 87 };
typedef void (*key_fn)(void *, struct wl_proxy *, uint32_t, uint32_t, uint32_t, uint32_t);

static struct wl_proxy *window;
static key_fn forward;
static int full;

static void key(void *data, struct wl_proxy *board, uint32_t serial, uint32_t time,
    uint32_t code, uint32_t state) {
  if (code != F11 || !window) return forward(data, board, serial, time, code, state);
  if (state != 1) return;
  full = !full;
  if (full)
    wl_proxy_marshal_flags(window, SET_FULLSCREEN, NULL, wl_proxy_get_version(window), 0, NULL);
  else
    wl_proxy_marshal_flags(window, UNSET_FULLSCREEN, NULL, wl_proxy_get_version(window), 0);
}

int wl_proxy_add_listener(struct wl_proxy *proxy, void (**events)(void), void *data) {
  static int (*real)(struct wl_proxy *, void (**)(void), void *);
  static void (*ours[EVENTS])(void);
  if (!real) real = dlsym(RTLD_NEXT, "wl_proxy_add_listener");
  const char *kind = wl_proxy_get_class(proxy);
  if (!strcmp(kind, "xdg_toplevel")) window = proxy;
  if (!strcmp(kind, "wl_keyboard")) {
    memcpy(ours, events, sizeof ours);
    forward = (key_fn)ours[KEY];
    ours[KEY] = (void (*)(void))key;
    events = ours;
  }
  return real(proxy, events, data);
}

// Lo que abra labwc no la hereda.
__attribute__((constructor)) static void alone(void) { unsetenv("LD_PRELOAD"); }
