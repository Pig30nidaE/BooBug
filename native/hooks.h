#pragma once
#include <stdlib.h>
#include <pthread.h>
#include <time.h>
#include <unistd.h>
void *bb_allocate(size_t bytes);
void *bb_allocate_zeroed(size_t count, size_t size);
void bb_release(void *ptr);
int bb_create(pthread_t *, const pthread_attr_t *, void *(*)(void *), void *);
int bb_join(pthread_t, void **);
int bb_sleep(useconds_t);
int bb_nanosleep(const struct timespec *, struct timespec *);
int bb_cond_wait(pthread_cond_t *, pthread_mutex_t *);
#define malloc(bytes) bb_allocate(bytes)
#define calloc(count, size) bb_allocate_zeroed((count), (size))
#define free(ptr) bb_release(ptr)
#define pthread_create(...) bb_create(__VA_ARGS__)
#define pthread_join(...) bb_join(__VA_ARGS__)
#define usleep(...) bb_sleep(__VA_ARGS__)
#define nanosleep(...) bb_nanosleep(__VA_ARGS__)
#define pthread_cond_wait(...) bb_cond_wait(__VA_ARGS__)
