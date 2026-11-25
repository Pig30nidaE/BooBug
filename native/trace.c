#define _GNU_SOURCE
#include <dlfcn.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <time.h>
#include <errno.h>
#ifdef __linux__
#include <sys/syscall.h>
#endif
#include <sanitizer/asan_interface.h>

/* Only the edited translation unit is instrumented. Its hooks write to a
   separate file so program output can never be mistaken for a debugger event. */
static pthread_once_t initialized = PTHREAD_ONCE_INIT;
static pthread_mutex_t trace_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_mutex_t heap_lock = PTHREAD_MUTEX_INITIALIZER;
static int trace_fd = -1;
static uintptr_t image_base;
static unsigned int count;
static void setup(void) {
    Dl_info image;
    if (dladdr((void *)&setup, &image)) image_base = (uintptr_t)image.dli_fbase;
    const char *file = getenv("BOOBUG_TRACE");
    if (file) trace_fd = open(file, O_WRONLY | O_APPEND | O_CLOEXEC);
}
static void record_detail(const char *kind, uintptr_t pc, uintptr_t ptr, size_t bytes,
                          uintptr_t value, uintptr_t from) {
    int saved_errno = errno;
    pthread_once(&initialized, setup);
    if (trace_fd < 0) { errno = saved_errno; return; }
    uint64_t thread = 0;
#ifdef __APPLE__
    pthread_threadid_np(NULL, &thread);
#else
    thread = (uint64_t)syscall(SYS_gettid);
#endif
    pthread_mutex_lock(&trace_lock);
    if (count <= 20000) {
        char row[160];
        struct timespec stamp;
        clock_gettime(CLOCK_MONOTONIC, &stamp);
        unsigned long long us = (unsigned long long)stamp.tv_sec * 1000000 + stamp.tv_nsec / 1000;
        int length = snprintf(row, sizeof row, "%s %llx %llx %llx %zu %llu %llx %llx\n",
            count == 20000 ? "limit" : kind, (unsigned long long)thread,
            (unsigned long long)(pc - image_base), (unsigned long long)ptr, bytes, us,
            (unsigned long long)value, (unsigned long long)from);
        (void)write(trace_fd, row, (size_t)length);
        ++count;
    }
    pthread_mutex_unlock(&trace_lock);
    errno = saved_errno;
}
static void record(const char *kind, uintptr_t pc, uintptr_t ptr, size_t bytes) {
    record_detail(kind, pc, ptr, bytes, 0, 0);
}
void __cyg_profile_func_enter(void *fn, void *caller) { record("enter", (uintptr_t)fn, 0, 0); }
void __cyg_profile_func_exit(void *fn, void *caller) {
    pthread_once(&initialized, setup);
    record("exit", (uintptr_t)fn, (uintptr_t)caller - image_base, 0);
}
void __sanitizer_cov_trace_pc_guard_init(uint32_t *begin, uint32_t *end) {
    while (begin < end) *begin++ = 1;
}
#define CALL_SITE ((uintptr_t)__builtin_extract_return_addr(__builtin_return_address(0)) - 1)
void __boobug_store(void *dst, uint64_t value, void *from, unsigned site) {
    record_detail("store", CALL_SITE, (uintptr_t)dst, site, value, (uintptr_t)from);
}
void __sanitizer_cov_trace_pc_guard(uint32_t *guard) { record("execute", CALL_SITE, 0, 0); }
void *bb_allocate(size_t bytes) {
    pthread_mutex_lock(&heap_lock);
    void *ptr = malloc(bytes);
    record_detail(ptr ? "alloc" : "alloc-failed", CALL_SITE, (uintptr_t)ptr, bytes, 1, 0);
    pthread_mutex_unlock(&heap_lock);
    return ptr;
}
void *bb_allocate_zeroed(size_t count, size_t size) {
    pthread_mutex_lock(&heap_lock);
    void *ptr = calloc(count, size);
    record_detail(ptr ? "alloc" : "alloc-failed", CALL_SITE, (uintptr_t)ptr, count * size, 2, 0);
    pthread_mutex_unlock(&heap_lock);
    return ptr;
}
void bb_release(void *ptr) {
    uintptr_t address = (uintptr_t)ptr;
    if (address) record("free-attempt", CALL_SITE, address, 0);
    pthread_mutex_lock(&heap_lock);
    free(ptr);
    if (address) record("free", CALL_SITE, address, 0);
    pthread_mutex_unlock(&heap_lock);
}
#ifndef BB_NO_ASAN
void __asan_on_error(void) {
    const char *reason = __asan_get_report_description();
    if (reason && strcmp(reason, "heap-use-after-free") == 0)
        record("uaf", (uintptr_t)__asan_get_report_pc(),
               (uintptr_t)__asan_get_report_address(), __asan_get_report_access_size());
}

#endif

#include <errno.h>
struct bb_start { void *(*entry)(void *); void *arg; };
static void bb_end(void *pc) { record("thread-exit", (uintptr_t)pc, 0, 0); }
static void *bb_start_thread(void *context) {
    struct bb_start start = *(struct bb_start *)context;
    free(context);
    record("thread-start", (uintptr_t)start.entry, 0, 0);
    void *result;
    pthread_cleanup_push(bb_end, (void *)start.entry);
    result = start.entry(start.arg);
    pthread_cleanup_pop(1);
    return result;
}
int bb_create(pthread_t *thread, const pthread_attr_t *attr, void *(*entry)(void *), void *arg) {
    struct bb_start *start = malloc(sizeof *start);
    if (!start) return ENOMEM;
    *start = (struct bb_start){entry, arg};
    int rc = pthread_create(thread, attr, bb_start_thread, start);
    if (rc) free(start);
    return rc;
}
#define BB_WAIT(call) do { uintptr_t pc = CALL_SITE; record("wait", pc, 0, 0); \
    int rc = (call); int saved = errno; record("wake", pc, 0, 0); errno = saved; return rc; } while (0)
int bb_join(pthread_t thread, void **out) { BB_WAIT(pthread_join(thread, out)); }
int bb_sleep(useconds_t usec) { BB_WAIT(usleep(usec)); }
int bb_nanosleep(const struct timespec *n, struct timespec *rem) { BB_WAIT(nanosleep(n, rem)); }
int bb_cond_wait(pthread_cond_t *cond, pthread_mutex_t *lock) { BB_WAIT(pthread_cond_wait(cond, lock)); }
