// C sources compiled into every traced program: malloc/calloc/realloc/free go through
// wrappers that append "alloc <ptr> <size> <line>" / "free <ptr> <line>" rows to the file in
// BOOBUG_HEAP, so the bridge knows every heap block and where it was made.
export const HOOKS_H = `#pragma once
#include <stdlib.h>
void *bb_malloc(size_t bytes, int line);
void *bb_calloc(size_t count, size_t bytes, int line);
void *bb_realloc(void *ptr, size_t bytes, int line);
void bb_free(void *ptr, int line);
#define malloc(bytes) bb_malloc((bytes), __LINE__)
#define calloc(count, bytes) bb_calloc((count), (bytes), __LINE__)
#define realloc(ptr, bytes) bb_realloc((ptr), (bytes), __LINE__)
#define free(ptr) bb_free((ptr), __LINE__)
`;

export const HOOKS_C = `#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
static int heap_fd = -2;
static void row(const char *kind, void *ptr, size_t bytes, int line) {
  if (heap_fd == -2) {
    const char *file = getenv("BOOBUG_HEAP");
    heap_fd = file ? open(file, O_WRONLY | O_APPEND | O_CLOEXEC) : -1;
  }
  if (heap_fd < 0) return;
  char text[96];
  int n = snprintf(text, sizeof text, "%s %llx %zu %d\\n", kind, (unsigned long long)(size_t)ptr, bytes, line);
  if (n > 0) (void)write(heap_fd, text, (size_t)n);
}
void *bb_malloc(size_t bytes, int line) { void *p = malloc(bytes); if (p) row("alloc", p, bytes, line); return p; }
void *bb_calloc(size_t count, size_t bytes, int line) { void *p = calloc(count, bytes); if (p) row("alloc", p, count * bytes, line); return p; }
void *bb_realloc(void *ptr, size_t bytes, int line) {
  void *p = realloc(ptr, bytes);
  if (p) { if (ptr) row("free", ptr, 0, line); row("alloc", p, bytes, line); }
  return p;
}
void bb_free(void *ptr, int line) { if (ptr) row("free", ptr, 0, line); free(ptr); }
`;
