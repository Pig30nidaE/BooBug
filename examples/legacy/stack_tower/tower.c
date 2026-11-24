#include <pthread.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <unistd.h>

struct relic { struct { int charge; } core; };
static atomic_int ready, done;

static void *watch(void *unused) {
    (void)unused;
    atomic_store(&ready, 1);
    while (!atomic_load(&done)) usleep(10000);
    return NULL;
}

static int inspect_floor(int value) {
    return value;
}

static int factorial(int n) {
    int values[5] = { n, 3, 5, 7, 9 };
    int *cell = &values[2];
    struct relic relic = { .core.charge = *cell };
    if (n == 1) return inspect_floor(n);
    return n * factorial(n - 1);
}

int main(void) {
    pthread_t worker;
    if (pthread_create(&worker, NULL, watch, NULL)) return 1;
    while (!atomic_load(&ready)) usleep(1000);
    unsigned char *small = malloc(64);
    int *large = calloc(2048, sizeof *large);
    int ledger[4096] = {0};
    ledger[9] = 27;
    int result = factorial(4);
    free(small);
    free(large);
    void *plots[256];
    for (int i = 0; i < 256; ++i) plots[i] = malloc(16);
    for (int i = 0; i < 256; ++i) free(plots[i]);
    atomic_store(&done, 1);
    pthread_join(worker, NULL);
    return result != 24;
}
