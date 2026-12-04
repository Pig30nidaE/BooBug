// This is the only program the public demo plays. The fixed and loop variants are
// accepted after adding free(cache); and the while block using the editor or Code mode.
export const DEMO_SOURCE = `#include <stdlib.h>

int charge(int n) {
  return n + 2;
}

int main(void) {
  int coins = 1;
  int * cache = malloc(16);
  coins = charge(coins);
  if (coins > 2) {
    coins += 4;
  }
  return coins;
}
`;

export const DEMO_REPO_URL = 'https://github.com/Pig30nidaE/BooBug';
export const DEMO_INSTALL_URL = `${DEMO_REPO_URL}#getting-started`;
export const INSTALL_NOTICE = `This browser demo does not compile C or access local files. To debug your own local projects, install BooBug: ${DEMO_INSTALL_URL}`;
