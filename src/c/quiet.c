#include <pebble.h>

// Exposed to JS as Natives.quietTimeActive() via the ffi block in manifest.json.
int32_t quietTimeActive(void) {
  return quiet_time_is_active() ? 1 : 0;
}
