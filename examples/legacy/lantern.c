#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

static void *worker(void *argument) {
    int number = *(int *)argument;
    int *lantern = malloc(sizeof *lantern);
    if (lantern) {
        *lantern = number * 10;
        usleep(900000);
        printf("Lantern %d glows at %d\n", number, *lantern);
        free(lantern);
    }
    return NULL;
}

int main(void) {
    pthread_t threads[3];
    int numbers[] = {1, 2, 3};
    int started = 0;
    for (int i = 0; i < 3; ++i) {
        if (pthread_create(&threads[i], NULL, worker, &numbers[i]))
            break;
        ++started;
    }
    for (int i = 0; i < started; ++i)
        pthread_join(threads[i], NULL);
    return started == 3 ? 0 : 1;
}
