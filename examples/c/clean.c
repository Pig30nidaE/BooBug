#include <stdlib.h>

int add(int a, int b) {
  return a + b;
}

int main(void) {
  int *block = malloc(8);
  int total = add(2, 3);
  free(block);
  return total;
}
