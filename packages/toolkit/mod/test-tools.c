/** Shortcuts for development in the settings of the game. The server only answers them with TEST_TOOLS=true. */
#include "test-tools.h"

static const int AMOUNTS[] = {100, 1000, 10000};
static const int OK = 1000;

static uint32_t diamondView;

/** Writes a number the way the game does, such as 21,310, and returns the end. */
static char *write(char *to, int value) {
  char digits[10];
  int count = 0;
  do digits[count++] = (char)('0' + value % 10);
  while (value /= 10);
  while (count) {
    *to++ = digits[--count];
    if (count && count % 3 == 0) *to++ = ',';
  }
  *to = 0;
  return to;
}

static Object *balance(char *buffer) {
  const char *start = "You have ", *rest = " diamonds.";
  char *end = buffer;
  while (*start) *end++ = *start++;
  end = write(end, number(callStatic(find(CONTENTS, "UserControl"), "get_Diamond", 0, NULL)));
  while ((*end++ = *rest++));
  return text(buffer);
}

static void onGranted(Object *reply, Handler *handler) {
  if (answer(reply) != OK) return;
  // No reply has a balance, so the game always adds up its own
  Class *user = find(CONTENTS, "UserControl");
  int diamonds = number(callStatic(user, "get_FreeDiamond", 0, NULL)) + handler->value;
  void *arguments[] = {&diamonds};
  callStatic(user, "set_FreeDiamond", 1, arguments);
  Object *view = il2cpp_gchandle_get_target(diamondView);
  char words[48];
  balance(words);
  if (exists(view)) setText(child(view, "Contents/Message/Text"), words);
}

static void onAmount(Handler *handler) { request("Test", "grantDiamonds", handler->value, onGranted); }

static void openDiamonds(Handler *handler) {
  (void)handler;
  char words[48];
  Object *parameters = create(findInside(find(POPUPS, "Popup"), "Params"));
  setField(parameters, "title", text("Test diamonds"));
  setField(parameters, "message", balance(words));
  setField(parameters, "btnOkText", text("Close"));
  Object *view = openPopup("System/Popup_Notice_1Btn", parameters);
  if (!view) return;
  if (diamondView) il2cpp_gchandle_free(diamondView);
  diamondView = il2cpp_gchandle_new(view, false);
  move(child(view, "Contents/Message"), 0, 110);
  for (int i = 0; i < 3; i++) {
    Object *button = copy(child(view, "Contents/BtnOk"), child(view, "Contents"));
    move(button, (float)(i - 1) * 340, 190);
    char label[12] = "+";
    write(label + 1, AMOUNTS[i]);
    setText(child(button, "Base/Text"), label);
    onTap(button, onAmount, AMOUNTS[i]);
  }
}

void addTestTools(Object *settings) {
  // The dash is part of the name
  Object *list = child(settings, "Area/Contents/Background/-LayoutFunctions");
  Object *section = copy(child(list, "LayoutSupport"), list);
  call(section, "SetAsFirstSibling", 0, NULL);
  setText(child(section, "Title/TitleText"), "Test tools");
  Object *button = child(section, "Support/BtnSupportCenter");
  setText(child(button, "Base/Text"), "Diamonds");
  onTap(button, openDiamonds, 0);
  bool no = false;
  void *arguments[] = {&no};
  call(call(child(section, "Support/BtnPolicy"), "get_gameObject", 0, NULL), "SetActive", 1, arguments);
}
