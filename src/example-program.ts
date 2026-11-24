// The single C example the spike runs. The malloc on line 22 is never freed.
export const EXAMPLE_SOURCE = `int square(int n) {
  int result = n * n;
  return result;
}

int fill(int count) {
  int block = malloc(16);
  int i = 0;
  int sum = 0;
  int sq = 0;
  while (i < count) {
    sq = square(i);
    sum = sum + sq;
    i = i + 1;
  }
  free(block);
  return sum;
}

int main() {
  int total = fill(3);
  int lost = malloc(32);
  if (total > 4) {
    total = total - 1;
  } else {
    total = total + 1;
  }
  return total;
}
`;
