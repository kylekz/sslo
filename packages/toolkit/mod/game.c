#include "game.h"

extern void *malloc(size_t size);
extern void *memcpy(void *to, const void *from, size_t size);

#define DEFINE(result, name, parameters) result(*il2cpp_##name) parameters;
IL2CPP_FUNCTIONS(DEFINE)

/** Where the values of a list begin. */
static Object **items(Object *list) { return (Object **)((char *)list + 32); }
/** Tells the game's garbage collector about the value, which would otherwise be free to remove it. */
static void put(Object *list, int index, Object *value) {
  il2cpp_gc_wbarrier_set_field(list, items(list) + index, value);
}

bool isNamed(const char *a, const char *b) {
  while (*a && *a == *b) a++, b++;
  return *a == *b;
}

Class *find(const char *space, const char *name) {
  size_t count;
  const void **assemblies = il2cpp_domain_get_assemblies(il2cpp_domain_get(), &count);
  for (size_t i = 0; i < count; i++) {
    Class *class = il2cpp_class_from_name(il2cpp_assembly_get_image(assemblies[i]), space, name);
    if (class) return class;
  }
  LOG("There is no class %s in %s", name, space);
  return NULL;
}

Class *findInside(Class *class, const char *name) {
  void *next = NULL;
  for (Class *inside; (inside = il2cpp_class_get_nested_types(class, &next));)
    if (isNamed(il2cpp_class_get_name(inside), name)) return inside;
  LOG("There is no class %s in %s", name, il2cpp_class_get_name(class));
  return NULL;
}

static Object *invoke(const Method *method, Object *object, void **arguments) {
  Object *error = NULL;
  Object *result = il2cpp_runtime_invoke(method, object, arguments, &error);
  if (!error) return result;
  LOG("%s failed with %s", method->name, il2cpp_class_get_name(il2cpp_object_get_class(error)));
  return NULL;
}

Object *callStatic(Class *class, const char *name, int count, void **arguments) {
  const Method *method = il2cpp_class_get_method_from_name(class, name, count);
  if (method) return invoke(method, NULL, arguments);
  LOG("There is no %s with %d parameters in %s", name, count, il2cpp_class_get_name(class));
  return NULL;
}

Object *call(Object *object, const char *name, int count, void **arguments) {
  if (!object) {
    LOG("%s was called on nothing", name);
    return NULL;
  }
  Class *class = il2cpp_object_get_class(object);
  const Method *method = il2cpp_class_get_method_from_name(class, name, count);
  if (method) return invoke(method, object, arguments);
  LOG("There is no %s with %d parameters in %s", name, count, il2cpp_class_get_name(class));
  return NULL;
}

/**
 * For methods that exist with different parameters, because the interface only tells them apart by how many they have.
 * One parameter with its type has to be enough to know which is meant.
 */
static const Method *findOverload(Class *class, const char *name, uint32_t count, uint32_t which, const char *type) {
  void *next = NULL;
  for (const Method *method; (method = il2cpp_class_get_methods(class, &next));)
    if (isNamed(method->name, name) && il2cpp_method_get_param_count(method) == count &&
        !il2cpp_method_is_generic(method) &&
        isNamed(il2cpp_type_get_name(il2cpp_method_get_param(method, which)), type))
      return method;
  LOG("There is no %s with a %s in %s", name, type, il2cpp_class_get_name(class));
  return NULL;
}

Object *create(Class *class) {
  Object *object = il2cpp_object_new(class);
  call(object, ".ctor", 0, NULL);
  return object;
}

Object *text(const char *value) { return il2cpp_string_new(value); }
int number(Object *boxed) { return *(int *)il2cpp_object_unbox(boxed); }

void setField(Object *object, const char *name, Object *value) {
  void *field = il2cpp_class_get_field_from_name(il2cpp_object_get_class(object), name);
  if (field) il2cpp_field_set_value(object, field, value);
  else LOG("There is no field %s", name);
}

bool exists(Object *object) { return object && *(void **)((char *)object + 0x10); }

Object *place(Object *component) { return call(component, "get_transform", 0, NULL); }
static Object *container(Object *component) { return call(component, "get_gameObject", 0, NULL); }

Object *child(Object *parent, const char *path) {
  void *arguments[] = {text(path)};
  Object *found = call(place(parent), "Find", 1, arguments);
  if (!found) LOG("There is nothing at %s", path);
  return found;
}

static Object *typeOf(const char *space, const char *name) {
  return il2cpp_type_get_object(il2cpp_class_get_type(find(space, name)));
}

Object *part(Object *of, const char *name) {
  const Method *get = findOverload(find("UnityEngine", "GameObject"), "GetComponent", 1, 0, "System.Type");
  void *arguments[] = {typeOf("UnityEngine.UI", name)};
  return invoke(get, container(of), arguments);
}

Object *copy(Object *of, Object *parent) {
  const Method *instantiate = findOverload(find("UnityEngine", "Object"), "Instantiate", 3, 2, "System.Boolean");
  bool keepsPosition = false;
  void *arguments[] = {container(of), place(parent), &keepsPosition};
  return place(invoke(instantiate, NULL, arguments));
}

void move(Object *of, float x, float y) {
  float position[] = {x, y};
  void *arguments[] = {position};
  call(place(of), "set_anchoredPosition", 1, arguments);
}

void setText(Object *of, const char *words) {
  void *arguments[] = {text(words)};
  call(part(of, "Text"), "set_text", 1, arguments);
}

static void describeLevel(Object *of, int depth) {
  Object *object = container(of);
  bool yes = true, no = false;
  void *arguments[] = {typeOf("UnityEngine", "Component"), &yes, &no, &yes, &no, NULL};
  Object *components = call(object, "GetComponentsInternal", 6, arguments);
  char line[512], *end = line;
  // The first one is always the place itself
  for (uint32_t i = 1; components && i < il2cpp_array_length(components); i++) {
    *end++ = ' ';
    for (const char *c = il2cpp_class_get_name(il2cpp_object_get_class(items(components)[i])); *c && end < line + 500;)
      *end++ = *c++;
  }
  *end = 0;
  char name[64];
  Object *words = call(object, "get_name", 0, NULL);
  int length = il2cpp_string_length(words) < 63 ? il2cpp_string_length(words) : 63;
  for (int i = 0; i < length; i++) name[i] = (char)il2cpp_string_chars(words)[i];
  name[length] = 0;
  bool isShown = *(bool *)il2cpp_object_unbox(call(object, "get_activeSelf", 0, NULL));
  LOG("%*s\"%s\"%s%s", depth * 2, "", name, line, isShown ? "" : ", hidden");
  int children = number(call(of, "get_childCount", 0, NULL));
  for (int i = 0; i < children; i++) {
    void *index[] = {&i};
    describeLevel(call(of, "GetChild", 1, index), depth + 1);
  }
}

void describe(Object *of) { describeLevel(place(of), 0); }

enum { PARAMETER_COUNT = 0x4a };

/**
 * A C# delegate holds the address of the code and the description of its method. Ours is a copy of the description of
 * some static method, with our address in it. It is never freed, because nobody tells us when the game is done with it.
 */
static Object *delegate(Class *class, Code code, uint8_t parameters, int value) {
  Handler *handler = malloc(sizeof *handler);
  const Method *some = il2cpp_class_get_method_from_name(find("Ext.Unity3D", "UnityExtension"), "Quit", 0);
  memcpy(handler->description, some, sizeof handler->description);
  handler->description[PARAMETER_COUNT] = parameters;
  handler->method.code = code;
  handler->value = value;
  Object *object = il2cpp_object_new(class);
  *(Code *)((char *)object + 0x10) = code;
  *(Handler **)((char *)object + 0x28) = handler;
  return object;
}

void onTap(Object *button, void (*code)(Handler *), int value) {
  Object *event = create(findInside(find("UnityEngine.UI", "Button"), "ButtonClickedEvent"));
  setField(part(button, "Button"), "m_OnClick", event);
  void *arguments[] = {delegate(find("UnityEngine.Events", "UnityAction"), (Code)code, 0, value)};
  call(event, "AddListener", 1, arguments);
}

Code replace(Class *class, const char *name, Code code) {
  Method *method = il2cpp_class_get_method_from_name(class, name, 0);
  Code original = method->code;
  method->code = code;
  return original;
}

Object *openPopup(const char *layout, Object *parameters) {
  bool no = false;
  void *arguments[] = {text(layout), parameters, NULL, NULL, NULL, &no, &no};
  return callStatic(find(CONTROLS, "ViewControl"), "OpenPopup", 7, arguments);
}

static Object *staticField(Class *class, const char *name) {
  Object *value = NULL;
  il2cpp_field_static_get_value(il2cpp_class_get_field_from_name(class, name), &value);
  return value;
}

void request(const char *class, const char *method, int value, void (*done)(Object *, Handler *)) {
  Class *client = find(CLIENT, "Client");
  Object *parameters = il2cpp_array_new(find("System", "Object"), 3);
  put(parameters, 0, callStatic(client, "get_userObjectID", 0, NULL));
  put(parameters, 1, staticField(client, "accessToken"));
  put(parameters, 2, il2cpp_value_box(find("System", "Int32"), &value));
  const Method *send = il2cpp_class_get_method_from_name(client, "request", 5);
  Class *callback = il2cpp_class_from_type(il2cpp_method_get_param(send, 0));
  bool ignoresTables = false;
  void *arguments[] = {delegate(callback, (Code)done, 1, value), &ignoresTables, text(class), text(method), parameters};
  invoke(send, staticField(client, "uniqueInstance"), arguments);
}

int answer(Object *reply) { return number(call(reply, "get_code", 0, NULL)); }
