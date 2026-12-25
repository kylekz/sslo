/** Runs when the game starts, and gets our code its turn. See docs/mod.md. */
#include "card-list.h"
#include "test-tools.h"

extern void *dlopen(const char *file, int flags);
extern void *dlsym(void *library, const char *name);
extern int pthread_create(long *thread, const void *options, void *(*run)(void *), void *argument);
extern int usleep(unsigned microseconds);

/** The game's compiled C# code, and how to ask for it only once the game has loaded it: RTLD_LAZY | RTLD_NOLOAD. */
#ifdef __APPLE__
#define GAME "@executable_path/Frameworks/UnityFramework.framework/UnityFramework"
static const int IF_LOADED = 0x1 | 0x10;
#else
#define GAME "libil2cpp.so"
static const int IF_LOADED = 0x1 | 0x4;
#endif

/** Methods that Unity calls by itself. */
typedef void (*Message)(Object *, const Method *);
static Message startPopup, updateScroller;

/** For every window, when it opens. */
static void onPopupStart(Object *popup, const Method *method) {
  startPopup(popup, method);
  const char *name = il2cpp_class_get_name(il2cpp_object_get_class(popup));
  LOG("%s opened", name);
  if (isNamed(name, "SettingPopup")) addTestTools(popup);
  fillCards(popup);
}

/** For everything on the screen that can scroll, in every frame. */
static void onScrollerUpdate(Object *scroller, const Method *method) {
  updateScroller(scroller, method);
  moveCards(scroller);
}

static void *start(void *nothing) {
  void *game;
  while (!(game = dlopen(GAME, IF_LOADED))) usleep(20000);
#define LOAD(result, name, parameters) il2cpp_##name = (result(*) parameters)dlsym(game, "il2cpp_" #name);
  IL2CPP_FUNCTIONS(LOAD)
#undef LOAD
  // First come C#'s own classes, then the main thread, which is almost the end of the preparations
  while (!il2cpp_get_corlib()) usleep(20000);
  for (size_t threads = 0; !threads; usleep(20000)) il2cpp_thread_get_all_attached_threads(&threads);
  // The garbage collector ends the game if a thread that it does not know needs memory
  void *thread = il2cpp_thread_attach(il2cpp_domain_get());
  startPopup = (Message)replace(find(POPUPS, "Popup"), "Start", (Code)onPopupStart);
  updateScroller = (Message)replace(find("UnityEngine.UI", "ScrollRect"), "LateUpdate", (Code)onScrollerUpdate);
  il2cpp_thread_detach(thread);
  LOG("The test tools are in the game");
  return nothing;
}

__attribute__((constructor)) static void load(void) {
  long thread;
  pthread_create(&thread, NULL, start, NULL);
}
