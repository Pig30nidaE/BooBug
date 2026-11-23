#include <stdio.h>
#include "lantern.h"

int descend(int floor) {
    char inscription[16];
    snprintf(inscription, sizeof inscription, "Floor %d", floor);
    char *lantern = light_lantern(inscription);
    if (!lantern) return 0;

    // Debugging exercise: the deepest floor returns with its lantern still allocated.
    if (floor == 1) return 1;
    int below = descend(floor - 1);
    put_out(lantern);
    return 1 + below;
}
