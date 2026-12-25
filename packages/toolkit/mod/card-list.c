/**
 * Every card of the game in one list, by album and theme. It uses the window in which players choose a card. There are
 * about 1,800 cards, but only enough rows to fill the screen. They move along and get other cards.
 */
#include "card-list.h"

extern void *malloc(size_t size);
extern void free(void *memory);
extern void qsort(void *list, size_t count, size_t size, int (*compare)(const void *, const void *));

enum { COLUMNS = 9, ROWS = 6, HEADERS = 6, HEADER_HEIGHT = 62, ROW_HEIGHT = 160, COLUMN_WIDTH = 104, VIEW_HEIGHT = 500 };
static const int OK = 1000, INVENTORY_FULL = -7010;
static const char *GRADES[] = {"Grade C", "Grade B", "Grade A", "Grade S", "Grade R"};

typedef struct {
  /** The game's own CardControl.Data, which it keeps until it closes. */
  Object *data;
  int album, theme, code;
} Card;

/** What is below each other: the name of a theme, or up to nine cards of it. */
typedef struct {
  bool isHeader;
  int number, firstCard, cardCount, top;
} Line;

static Card *cards;
static Line *lines;
static int cardCount, lineCount, height, grade = 4;
/** The parts on the screen, which line each shows, and what a tap on each card does. */
static uint32_t openWindow, headers, rows, plainButton, gradeButton, scrollArea;
static int headerLines[HEADERS], rowLines[ROWS];
static Handler *taps[ROWS * COLUMNS];

/** Keeps the game from removing an object that only we know. */
static void keep(uint32_t *handle, Object *object) {
  if (*handle) il2cpp_gchandle_free(*handle);
  *handle = il2cpp_gchandle_new(object, false);
}

void keepButton(Object *button) { keep(&plainButton, button); }

static int compare(const void *a, const void *b) {
  const Card *first = a, *second = b;
  if (first->album != second->album) return first->album - second->album;
  return first->theme != second->theme ? first->theme - second->theme : first->code - second->code;
}

/** C#'s own table: a list of entries with a hash, the next entry, the key and the value. */
typedef struct {
  int hash, next, key;
  Object *value;
} Entry;

static void readCards(void) {
  Object *map = staticField(find(CONTENTS, "CardControl"), "<Map>k__BackingField");
  int used;
  readField(map, "count", &used);
  const Entry *entries = (const Entry *)items(getField(map, "entries"));
  free(cards);
  cards = malloc((size_t)used * sizeof *cards);
  cardCount = 0;
  for (int i = 0; i < used; i++) {
    if (entries[i].hash < 0) continue;
    Object *data = entries[i].value;
    int album = number(call(data, "get_GroupCode", 0, NULL)), theme = number(call(data, "get_ThemeCode", 0, NULL));
    cards[cardCount++] = (Card){data, album, theme, entries[i].key};
  }
  qsort(cards, (size_t)cardCount, sizeof *cards, compare);
}

static void layOut(void) {
  free(lines);
  lines = malloc((size_t)cardCount * 2 * sizeof *lines);
  lineCount = height = 0;
  int headerCount = 0, rowCount = 0;
  for (int first = 0; first < cardCount;) {
    lines[lineCount++] = (Line){true, headerCount++, first, 0, height};
    height += HEADER_HEIGHT;
    int end = first;
    while (end < cardCount && cards[end].theme == cards[first].theme) end++;
    for (; first < end; first += COLUMNS) {
      lines[lineCount++] = (Line){false, rowCount++, first, end - first < COLUMNS ? end - first : COLUMNS, height};
      height += ROW_HEIGHT;
    }
    first = end;
  }
}

static Object *nameOf(Object *data, const char *kind) { return call(call(data, kind, 0, NULL), "get_Name", 0, NULL); }

/** Power-up cards have no theme, and the game cannot describe a card without one. */
static bool isPowerUp(const Card *card) { return !call(card->data, "get_Theme", 0, NULL); }

static void showHeader(Object *header, const Line *line) {
  const Card *card = &cards[line->firstCard];
  float position[2];
  readPosition(header, position);
  move(header, position[0], -30 - (float)line->top);
  setText(child(header, "Name"), isPowerUp(card) ? text("Power-up cards") : nameOf(card->data, "get_Theme"));
  setText(child(header, "TicketCount"), isPowerUp(card) ? text("One grade") : nameOf(card->data, "get_Group"));
  show(header, true);
}

static Object *describeCard(const Card *card) {
  // Otherwise the glow of a card is also drawn outside of the scroll area
  bool isInScrollArea = true, isPowerUpCard = isPowerUp(card);
  int level = 1;
  void *arguments[] = {card->data, &grade, &level, &isInScrollArea};
  if (!isPowerUpCard) return callStatic(find(CONTROLS, "ViewControl"), "SetCardSmall", 4, arguments);
  Object *look = create(findInside(find(VIEWS ".sub", "CardSmallView"), "Params"));
  setField(look, "photoPath", call(card->data, "get_SmallImagePath", 0, NULL));
  writeField(look, "isMaterialCard", &isPowerUpCard);
  writeField(look, "isStencil", &isInScrollArea);
  return look;
}

static void showCard(Object *item, const Card *card) {
  void *look[] = {describeCard(card)};
  call(getField(component(item, VIEWS ".sub", "SelectCardItem"), "cardView"), "Refresh", 1, look);
}

static void showRow(Object **row, Handler **handlers, const Line *line) {
  for (int column = 0; column < COLUMNS; column++) {
    bool isUsed = column < line->cardCount;
    show(row[column], isUsed);
    if (!isUsed) continue;
    move(row[column], (float)(column * COLUMN_WIDTH), (float)(HEADER_HEIGHT - line->top));
    showCard(row[column], &cards[line->firstCard + column]);
    handlers[column]->value = cards[line->firstCard + column].code;
  }
}

/** Gives every line that can be seen from here one of the parts, unless it already has it. */
static void showLines(int top) {
  Object **headerParts = items(il2cpp_gchandle_get_target(headers)), **rowParts = items(il2cpp_gchandle_get_target(rows));
  for (int i = 0; i < lineCount && lines[i].top < top + VIEW_HEIGHT; i++) {
    const Line *line = &lines[i];
    if (line->top + (line->isHeader ? HEADER_HEIGHT : ROW_HEIGHT) < top) continue;
    int part = line->number % (line->isHeader ? HEADERS : ROWS);
    int *shown = line->isHeader ? &headerLines[part] : &rowLines[part];
    if (*shown == i) continue;
    *shown = i;
    if (line->isHeader) showHeader(headerParts[part], line);
    else showRow(rowParts + part * COLUMNS, taps + part * COLUMNS, line);
  }
}

static void forgetLines(void) {
  for (int i = 0; i < HEADERS; i++) headerLines[i] = -1;
  for (int i = 0; i < ROWS; i++) rowLines[i] = -1;
}

static void onClosed(bool isOk, Handler *handler) { (void)isOk, (void)handler; }

/** Lets the game add the cards of the reply and show them, like any card that a player gets. */
static void onGranted(Object *reply, Object *rewards, Handler *handler) {
  (void)handler;
  showLoading(false);
  if (answer(reply) == INVENTORY_FULL) openNotice("No room", text("Your inventory is full."), "OK");
  if (answer(reply) != OK) return;
  Class *provider = find(CONTENTS, "ProvideControl");
  Object *list = create(parameterClass(provider, "AddRewards", 3, 0));
  Class *kind = findInside(provider, "Data");
  int count = number(call(rewards, "get_Count", 0, NULL));
  for (int i = 0; i < count; i++) {
    void *index[] = {&i};
    Object *reward = il2cpp_object_new(kind);
    call(reward, ".ctor", 1, (void *[]){call(rewards, "get_Item", 1, index)});
    call(list, "Add", 1, (void *[]){reward});
  }
  int noStore = -1;
  callStatic(provider, "Clear", 0, NULL);
  callStatic(provider, "AddRewards", 3, (void *[]){list, text(""), &noStore});
  Object *words = create(findInside(provider, "Param"));
  setField(words, "title", text("New card"));
  setField(words, "message", text("From the test tools"));
  setField(words, "btnOkText", text("OK"));
  Object *closed = callback(parameterClass(provider, "Open", 3, 1), (Code)onClosed, 1, 0);
  callStatic(provider, "Open", 3, (void *[]){words, closed, text("")});
}

/** The game turns the reply into a list in a step of another call, which then goes on with ours. */
static void onCard(Handler *handler) {
  Object *step = il2cpp_object_new(findInside(find(COMMANDS, "Store"), "<>c__DisplayClass27_0"));
  setField(step, "callback", callback(parameterClass(find(COMMANDS, "Store"), "getPointReward", 3, 0), (Code)onGranted, 2, 0));
  int numbers[] = {handler->value, grade};
  showLoading(true);
  request("Test", "grantCard", numbers, 2, callbackTo(replyClass(), step, "<getPointReward>b__0", 1));
}

static void onGrade(Handler *handler) {
  (void)handler;
  grade = (grade + 1) % 5;
  setText(child(il2cpp_gchandle_get_target(gradeButton), "Base/Text"), text(GRADES[grade]));
  forgetLines();
}

static Object *contentsOf(Object *scroller) { return call(scroller, "get_content", 0, NULL); }

/** After the last album comes the first one again. */
static void onNextAlbum(Handler *handler) {
  (void)handler;
  Object *contents = contentsOf(il2cpp_gchandle_get_target(scrollArea));
  float position[2];
  readPosition(contents, position);
  int now = 0, next;
  while (now + 1 < lineCount && lines[now + 1].top <= (int)position[1]) now++;
  for (next = now; next < lineCount; next++)
    if (lines[next].isHeader && cards[lines[next].firstCard].album != cards[lines[now].firstCard].album) break;
  // The last albums share one screen. Further down, the list would spring back
  int end = height > VIEW_HEIGHT ? height - VIEW_HEIGHT : 0;
  int target = next < lineCount && lines[next].top < end ? lines[next].top : end;
  call(il2cpp_gchandle_get_target(scrollArea), "StopMovement", 0, NULL);
  move(contents, position[0], (int)position[1] >= end ? 0 : (float)target);
}

static Object *addButton(Object *popup, float x, const char *words, void (*code)(Handler *)) {
  Object *button = copy(il2cpp_gchandle_get_target(plainButton), popup);
  moveBeside(button, child(popup, "BtnBack"), x, -43, 0.6f);
  setText(child(button, "Base/Text"), text(words));
  onTap(button, code, 0);
  return button;
}

void openCards(Handler *handler) {
  (void)handler;
  Object *parameters = create(findInside(find(POPUPS, "SelectCardPopup"), "Params"));
  setField(parameters, "title", text("Every card"));
  keep(&openWindow, openPopup("Custom/Popup_SelectCard_Artist", parameters));
}

void fillCards(Object *popup) {
  if (!openWindow || popup != il2cpp_gchandle_get_target(openWindow)) return;
  readCards();
  layOut();
  Object *contents = child(popup, "Area/Contents");
  Object *header = child(contents, "EachArtist"), *item = child(contents, "Items/ItemType");
  show(child(header, "PosName"), false);
  Class *anything = find("System", "Object");
  keep(&headers, createArray(anything, HEADERS));
  keep(&rows, createArray(anything, ROWS * COLUMNS));
  for (int i = 0; i < HEADERS; i++) {
    Object *name = copy(header, contents);
    put(il2cpp_gchandle_get_target(headers), i, name);
    show(name, false);
  }
  for (int i = 0; i < ROWS * COLUMNS; i++) {
    Object *button = copy(item, child(contents, "Items"));
    put(il2cpp_gchandle_get_target(rows), i, button);
    taps[i] = onTap(button, onCard, 0);
    show(button, false);
  }
  show(header, false);
  show(item, false);
  float total = (float)height;
  call(popup, "set_ContentsHeight", 1, (void *[]){&total});
  keep(&scrollArea, part(child(popup, "Area"), "ScrollRect"));
  forgetLines();
  // The arrow back does the same as the X here, so the buttons take its place
  show(child(popup, "BtnBack"), false);
  keep(&gradeButton, addButton(popup, 150, GRADES[grade], onGrade));
  addButton(popup, 800, "Next album", onNextAlbum);
  LOG("%d cards in %d lines", cardCount, lineCount);
}

void moveCards(Object *scroller) {
  if (!scrollArea || scroller != il2cpp_gchandle_get_target(scrollArea)) return;
  float position[2];
  readPosition(contentsOf(scroller), position);
  showLines((int)position[1]);
}
