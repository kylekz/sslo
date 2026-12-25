/** Android runs `load` when the game loads its own code, which names this library. See docs/mod.md. */
#include "test-tools.h"

extern void *dlopen(const char *file, int flags);
extern void *dlsym(void *library, const char *name);
extern int pthread_create(long *thread, const void *options, void *(*run)(void *), void *argument);
extern int usleep(unsigned microseconds);

static const int IF_LOADED = 0x1 | 0x4; // RTLD_LAZY | RTLD_NOLOAD

static void (*startPopup)(Object *popup, const Method *method);

/** Unity calls this for every window. */
static void onPopupStart(Object *popup, const Method *method) {
  startPopup(popup, method);
  if (isNamed(il2cpp_class_get_name(il2cpp_object_get_class(popup)), "SettingPopup")) addTestTools(popup);
}

static void *start(void *nothing) {
  void *game;
  while (!(game = dlopen("libil2cpp.so", IF_LOADED))) usleep(20000);
#define LOAD(result, name, parameters) il2cpp_##name = (result(*) parameters)dlsym(game, "il2cpp_" #name);
  IL2CPP_FUNCTIONS(LOAD)
#undef LOAD
  // Set once the classes can be looked up
  while (!il2cpp_get_corlib()) usleep(20000);
  startPopup = (void (*)(Object *, const Method *))replace(find(POPUPS, "Popup"), "Start", (Code)onPopupStart);
  LOG("The test tools are in the game");
  return nothing;
}

__attribute__((constructor)) static void load(void) {
  long thread;
  pthread_create(&thread, NULL, start, NULL);
}
