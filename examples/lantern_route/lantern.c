#include <stdio.h>
#include <stdlib.h>
#include "lantern.h"

char *light_lantern(const char *name) {
    char *lantern = malloc(32);
    if (lantern) snprintf(lantern, 32, "%s", name);
    return lantern;
}

void put_out(char *lantern) {
    free(lantern);
}
