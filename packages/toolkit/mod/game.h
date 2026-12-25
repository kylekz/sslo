/** Uses the game's own classes by name. `sslo code` finds the names. Everything has to run in the game's main thread. */
#pragma once
#include "il2cpp.h"

extern int __android_log_print(int priority, const char *tag, const char *format, ...);
/** `adb logcat -s SSLO` shows them. */
#define LOG(...) __android_log_print(4, "SSLO", __VA_ARGS__)

#define POPUPS "com.dalcomsoft.project.app.view.popup"
#define CONTROLS "com.dalcomsoft.project.app.control"
#define CONTENTS "com.dalcomsoft.project.app.control.contents"
#define CLIENT "com.dalcomsoft.project.client"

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
/** Unity removes its half of an object when a window closes, but the C# half stays. */
bool exists(Object *object);

/** Parts of the screen. They all go by their place, called transform, and paths look like "Contents/BtnOk". */
Object *place(Object *component);
Object *child(Object *parent, const char *path);
/** A component of Unity's interface, such as Text or Button. */
Object *part(Object *of, const char *name);
Object *copy(Object *of, Object *parent);
void move(Object *of, float x, float y);
void setText(Object *of, const char *words);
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
/** Replaces everything that a tap did, because copies still do what the original does. */
void onTap(Object *button, void (*code)(Handler *), int value);

/** Puts our code in the place of a method that Unity calls, such as Start, and returns the original. */
Code replace(Class *class, const char *method, Code code);

Object *openPopup(const char *layout, Object *parameters);
/** Sends a call to our server like the game does. The player and the token go first, and `value` arrives in the handler. */
void request(const char *class, const char *method, int value, void (*done)(Object *reply, Handler *));
int answer(Object *reply);
