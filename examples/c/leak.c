#include <stdlib.h>

int main(void) {
  int *a = malloc(16);
  int *b = malloc(32); // never freed: a leak at exit
  free(a);
  (void)b;
  return 7;
}
