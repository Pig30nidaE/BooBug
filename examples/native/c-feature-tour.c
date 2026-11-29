/* C17 tour. Open this file in BooBug and start the native debugger. */
#include <stdbool.h>
#include <stddef.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define LENGTH(array) (sizeof(array) / sizeof((array)[0]))
#define TYPE_OF(value) _Generic((value), double: "double", default: "other")

typedef enum { INTEGER, REAL } Kind;
typedef union { int integer; double real; } Value;
typedef struct { Kind kind; unsigned ready : 1; Value value; } Entry;
typedef int (*Transform)(int);

static atomic_uint visits = 0;
static _Thread_local unsigned local_visits;
_Static_assert(sizeof(uint32_t) * 8 >= 32, "A 32-bit unsigned type is required");

static inline int twice(int n) {
  ++local_visits;
  atomic_fetch_add_explicit(&visits, 1, memory_order_relaxed);
  return n * 2;
}

static unsigned factorial(unsigned n) {
  return n < 2 ? 1 : n * factorial(n - 1);
}

static int sum_args(unsigned count, ...) {
  va_list args;
  va_start(args, count);
  int result = 0;
  while (count-- > 0) result += va_arg(args, int);
  va_end(args);
  return result;
}

static int compare(const void *left, const void *right) {
  int a = *(const int *)left, b = *(const int *)right;
  return (a > b) - (a < b);
}

static double number(Entry entry) {
  if (!entry.ready) return 0.0;
  switch (entry.kind) {
    case INTEGER: return (double)entry.value.integer;
    case REAL: return entry.value.real;
  }
  return 0.0;
}

int main(void) {
  const int input[] = {4, 1, 3, 2};
  int matrix[2][2] = {{1, 2}, {3, 4}};
  const size_t count = LENGTH(input);
  _Alignas(16) char report[128] = {0};
  FILE *stream = NULL;
  int status = EXIT_FAILURE;
  int *items = malloc(sizeof input);
  int *scratch = calloc(count, sizeof *scratch);
  if (!items || !scratch) goto cleanup;

  memcpy(items, input, sizeof input);
  qsort(items, count, sizeof *items, compare);
  int *expanded = realloc(items, (count + 2) * sizeof *items);
  if (!expanded) goto cleanup;
  items = expanded;
  int **alias = &items;
  (*alias)[count] = 5;
  (*alias)[count + 1] = 6;
  memmove(scratch + 1, items, (count - 1) * sizeof *items);

  char *end;
  long key_number = strtol("3", &end, 10);
  if (*end != '\0' || key_number != 3) goto cleanup;
  int key = (int)key_number;
  const int *found = bsearch(&key, items, count, sizeof *items, compare);
  if (!found) goto cleanup;
  ptrdiff_t index = found - items;

  Transform transform = twice;
  int odd_sum = 0;
  for (size_t i = 0; i < count + 2; ++i) {
    if (items[i] == 6) break;
    if (items[i] % 2 == 0) continue;
    odd_sum += transform(*(items + i));
  }
  size_t row = 0;
  do {
    matrix[row][0] += scratch[row];
    ++row;
  } while (row < LENGTH(matrix));

  uint32_t bits = UINT32_C(3) << 1;
  bits = ((bits | 1u) ^ 2u) & 7u;
  Entry entries[] = {
    { .kind = INTEGER, .ready = 1, .value.integer = matrix[1][0] },
    { .kind = REAL, .ready = 1, .value.real = 2.5 },
  };
  double combined = number(entries[0]) + number(entries[1]);
  int score = sum_args(3, odd_sum, (int)factorial(4), (int)index);
  unsigned calls = atomic_load_explicit(&visits, memory_order_relaxed);
  bool ok = score == 44 && calls == 3u && local_visits == calls && combined == 6.5;
  if (!ok) goto cleanup;

  stream = tmpfile();
  if (!stream) goto cleanup;
  snprintf(report, sizeof report, "%s score=%d value=%.1f visits=%u bits=%u",
           TYPE_OF(combined), score, combined, calls, (unsigned)bits);
  if (fputs(report, stream) == EOF) goto cleanup;
  rewind(stream);
  if (!fgets(report, sizeof report, stream) || puts(report) == EOF) goto cleanup;
  status = EXIT_SUCCESS;

cleanup:
  if (stream) fclose(stream);
  free(scratch);
  free(items);
  return status;
}
