int workshop(int count) {
  int boards = malloc(16);
  int result = count + 1;
  free(boards);
  return result;
}

int basement(int mode) {
  int crate = malloc(32);
  if (mode == 0) {
    free(crate);
  }
  return mode;
}

int locked_attic() {
  return 0;
}

int main() {
  // 0: clean exit
  // 1: leaked block and failed exit
  // 2: runtime fault
  int mode = 1;
  int count = workshop(2);
  int result = basement(mode);
  if (mode == 2) {
    result = count / 0;
  }
  return result;
}
