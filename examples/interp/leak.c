int main() {
  int a = malloc(16);
  int b = malloc(32);
  free(a);
  return 7;
}
