// Three rooms: input, memory work, return and release.
int reserve(int bytes) {
  int storage = malloc(bytes);
  return storage;
}
int adjust(int value) {
  int result = value + 2;
  if (result > 3) {
    result = result * 2;
  }
  return result;
}
int main() {
  int input = 3;
  int storage = reserve(16);
  int answer = adjust(input);
  free(storage);
  return answer;
}
