/* Three rooms with real pointers, aliases, array writes and clean release. */
#include <stdlib.h>
#include <string.h>

typedef struct { int count; double ratio; } Sample;

static int *reserve(int count) {
  int *storage = calloc((size_t)count, sizeof *storage);
  return storage;
}

static int update(int *values) {
  int *alias = values;
  values[1] = 7;
  Sample sample = {2, 3.5};
  double ratio = sample.ratio;
  int result = alias[1] + sample.count + (int)ratio;
  return result;
}

int main(void) {
  int input[3] = {1, 2, 3};
  int *storage = reserve(3);
  if (!storage) return 1;
  memcpy(storage, input, sizeof input);
  int answer = update(storage);
  free(storage);
  storage = NULL;
  free(NULL);
  return answer == 12 ? 0 : 2;
}
