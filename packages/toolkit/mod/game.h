/** Uses the game's own classes by name. `sslo code` finds the names. Everything has to run in the game's main thread. */
#pragma once
#include "il2cpp.h"

/** Shown by `adb logcat -s SSLO` on Android, and on the iPhone in the Console app of the Mac. */
#ifdef __APPLE__
extern void syslog(int priority, const char *format, ...);
#define LOG(format, ...) syslog(5, "SSLO: " format, ##__VA_ARGS__)
#else
extern int __android_log_print(int priority, const char *tag, const char *format, ...);
#define LOG(...) __android_log_print(4, "SSLO", __VA_ARGS__)
#endif

#define POPUPS "com.dalcomsoft.project.app.view.popup"
#define CONTROLS "com.dalcomsoft.project.app.control"
#define CONTENTS "com.dalcomsoft.project.app.control.contents"
#define VIEWS "com.dalcomsoft.project.app.view"
#define CLIENT "com.dalcomsoft.project.client"
#define COMMANDS "com.dalcomsoft.project.client.command"

/** An empty namespace is "". */
Class *find(const char *space, const char *name);
/** A class that is written inside another one, such as Popup.Params. */
Class *findInside(Class *class, const char *name);
bool isNamed(const char *a, const char *b);

/** Arguments are pointers to numbers and yes or no, but objects themselves. Returns NULL if the method fails. */
Object *call(Object *object, const char *method, int count, void **arguments);
Object *callStatic(Class *class, const char *method, int count, void **arguments);
Object *create(Class *class);
Object *text(const char *value);
int number(Object *boxed);
void setField(Object *object, const char *name, Object *value);
Object *getField(Object *object, const char *name);
/** For fields that hold their value themselves, such as numbers and positions. */
void readField(Object *object, const char *name, void *value);
void writeField(Object *object, const char *name, void *value);
Object *staticField(Class *class, const char *name);
/** A list with a fixed length, and where its values begin. */
Object *createArray(Class *class, int length);
Object **items(Object *array);
void put(Object *array, int index, Object *value);
/** Unity removes its half of an object when a window closes, but the C# half stays. */
bool exists(Object *object);

/** Parts of the screen. They all go by their place, called transform, and paths look like "Contents/BtnOk". */
Object *place(Object *component);
Object *child(Object *parent, const char *path);
/** What a part of the screen can do. `part` is for Unity's own, such as Text or Button. */
Object *component(Object *of, const char *space, const char *name);
Object *part(Object *of, const char *name);
Object *copy(Object *of, Object *parent);
/** From where its parent has it, which depends on the layout. */
void move(Object *of, float x, float y);
void readPosition(Object *of, float position[2]);
/** For a copy whose original had another parent, and so counts from another place. Both need the same parent now. */
void moveBeside(Object *of, Object *other, float x, float y, float size);
void show(Object *of, bool isShown);
void setText(Object *of, Object *words);
/** Prints everything below a part of the screen, for whoever builds something out of it. */
void describe(Object *of);

/** What the game calls when something happened, with room for a value of ours. */
typedef struct {
  union {
    Method method;
    uint8_t description[0x50];
  };
  int value;
} Handler;
/** Makes a C# callback out of a function, which gets the parameters of the callback and then the handler. */
Object *callback(Class *class, Code code, int parameters, int value);
/** The same for a method of an object in the game. */
Object *callbackTo(Class *class, Object *object, const char *method, int parameters);
/** The class of a parameter. Callbacks and lists with a type have no name that `find` knows. */
Class *parameterClass(Class *class, const char *method, int count, int which);
/** Replaces everything that a tap did, because copies still do what the original does. The value can change later. */
Handler *onTap(Object *button, void (*code)(Handler *), int value);

/** Puts our code in the place of a method that Unity calls, such as Start, and returns the original. */
Code replace(Class *class, const char *method, Code code);

Object *openPopup(const char *layout, Object *parameters);
/** A window with one line of text and one button that closes it. */
Object *openNotice(const char *title, Object *message, const char *button);
/** Sends a call to our server like the game does, with the player and the token before the numbers. */
void request(const char *class, const char *method, const int *numbers, int count, Object *done);
/** What `request` calls with the reply. */
Class *replyClass(void);
Object *onReply(void (*code)(Object *reply, Handler *), int value);
int answer(Object *reply);
void showLoading(bool isLoading);
