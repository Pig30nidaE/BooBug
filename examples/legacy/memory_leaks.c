#include <stdlib.h>
#include <stdio.h>

int main() {
    int* c = malloc(sizeof(int));
    c[0] = 1;
    printf("%d\n", c[0]);

    return 0;
}