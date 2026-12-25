/** The part of Unity's IL2CPP interface that we use. Both versions of the game export all of it. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct Class Class;
typedef struct Image Image;
/** Anything in C#, also texts and lists. */
typedef struct Object Object;
typedef void (*Code)(void);

/** Only the beginning. Unity calls its messages, such as Start, through `code`, so replacing that is enough to hook one. */
typedef struct {
  Code code;
  void *invoker;
  const char *name;
} Method;

#define IL2CPP_FUNCTIONS(X)                                                    \
  X(void *, get_corlib, (void))                                                \
  X(void *, domain_get, (void))                                                \
  X(void **, thread_get_all_attached_threads, (size_t *))                      \
  X(void *, thread_attach, (void *))                                           \
  X(void, thread_detach, (void *))                                             \
  X(const void **, domain_get_assemblies, (void *, size_t *))                  \
  X(const Image *, assembly_get_image, (const void *))                         \
  X(Class *, class_from_name, (const Image *, const char *, const char *))     \
  X(Class *, class_from_type, (const void *))                                  \
  X(Class *, class_get_nested_types, (Class *, void **))                       \
  X(void *, class_get_type, (Class *))                                         \
  X(const char *, class_get_name, (Class *))                                   \
  X(const Method *, class_get_methods, (Class *, void **))                     \
  X(Method *, class_get_method_from_name, (Class *, const char *, int))        \
  X(void *, class_get_field_from_name, (Class *, const char *))                \
  X(uint32_t, method_get_param_count, (const Method *))                        \
  X(const void *, method_get_param, (const Method *, uint32_t))                \
  X(bool, method_is_generic, (const Method *))                                 \
  X(char *, type_get_name, (const void *))                                     \
  X(Object *, type_get_object, (void *))                                       \
  X(void, field_get_value, (Object *, void *, void *))                         \
  X(void, field_set_value, (Object *, void *, void *))                         \
  X(void, field_static_get_value, (void *, void *))                            \
  X(Object *, object_new, (Class *))                                           \
  X(Class *, object_get_class, (Object *))                                     \
  X(void *, object_unbox, (Object *))                                          \
  X(Object *, value_box, (Class *, void *))                                    \
  X(Object *, array_new, (Class *, size_t))                                    \
  X(uint32_t, array_length, (Object *))                                        \
  X(Object *, string_new, (const char *))                                      \
  X(const uint16_t *, string_chars, (Object *))                                \
  X(int, string_length, (Object *))                                            \
  X(Object *, runtime_invoke, (const Method *, void *, void **, Object **))    \
  X(void, gc_wbarrier_set_field, (Object *, Object **, Object *))              \
  X(uint32_t, gchandle_new, (Object *, bool))                                  \
  X(void, gchandle_free, (uint32_t))                                           \
  X(Object *, gchandle_get_target, (uint32_t))

/** Without `hidden`, Android takes these for the game's functions of the same name. */
#define DECLARE(result, name, parameters)                                      \
  extern __attribute__((visibility("hidden"))) result(*il2cpp_##name) parameters;
IL2CPP_FUNCTIONS(DECLARE)
#undef DECLARE
