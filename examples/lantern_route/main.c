#include <stdio.h>
#include "lantern.h"

int main(void) {
    int lit = descend(3);
    printf("%d lanterns lit in the crypt.\n", lit);
    return 0;
}
