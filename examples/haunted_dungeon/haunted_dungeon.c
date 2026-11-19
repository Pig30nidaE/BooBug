#define _POSIX_C_SOURCE 200809L

#include <inttypes.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

#ifndef DEMO_LEAK
#define DEMO_LEAK 0
#endif

#define WORKER_COUNT 3

typedef struct {
    int id;
    int mana;
} Ghost;

typedef struct {
    int id;
    const char *room;
} WorkerArgs;

static int shared_treasure = 0;
static pthread_mutex_t treasure_mutex = PTHREAD_MUTEX_INITIALIZER;
static pthread_mutex_t output_mutex = PTHREAD_MUTEX_INITIALIZER;

// One line per event, so a pixel visualizer can consume stdout.
static void trace_event(int tid, const char *event, const char *node,
                        const char *format, ...) {
    pthread_mutex_lock(&output_mutex);
    printf("[TRACE] tid=%d event=%s node=%s", tid, event, node);
    if (format != NULL && format[0] != '\0') {
        va_list args;
        va_start(args, format);
        putchar(' ');
        vprintf(format, args);
        va_end(args);
    }
    putchar('\n');
    fflush(stdout);
    pthread_mutex_unlock(&output_mutex);
}

static void pause_briefly(void) {
    struct timespec delay = {.tv_sec = 0, .tv_nsec = 250000000L};
    nanosleep(&delay, NULL);
}

static Ghost *summon_ghost(int tid) {
    trace_event(tid, "ENTER", "summon_ghost", "");

    Ghost *ghost = malloc(sizeof(*ghost));
    if (ghost == NULL) {
        trace_event(tid, "ERROR", "summon_ghost", "reason=out_of_memory");
        return NULL;
    }

    ghost->id = tid + 100;
    ghost->mana = 10;
    trace_event(tid, "ALLOC", "heap", "ghost=%d addr=%p bytes=%zu",
                ghost->id, (void *)ghost, sizeof(*ghost));
    trace_event(tid, "EXIT", "summon_ghost", "ghost=%d", ghost->id);
    return ghost;
}

static void release_ghost(int tid, Ghost *ghost) {
    trace_event(tid, "ENTER", "release_ghost", "");
    int ghost_id = ghost->id;
    uintptr_t address = (uintptr_t)ghost;
    free(ghost);
    trace_event(tid, "FREE", "heap", "ghost=%d addr=0x%" PRIxPTR,
                ghost_id, address);
    trace_event(tid, "EXIT", "release_ghost", "");
}

static void add_treasure(int tid, int amount) {
    trace_event(tid, "ENTER", "add_treasure", "amount=%d", amount);
    pthread_mutex_lock(&treasure_mutex);
    shared_treasure += amount;
    int total = shared_treasure;
    pthread_mutex_unlock(&treasure_mutex);
    trace_event(tid, "GLOBAL_WRITE", "shared_treasure", "value=%d", total);
    trace_event(tid, "EXIT", "add_treasure", "");
}

// Bounded recursion gives the map a nested call-stack example.
static int solve_riddle(int tid, int depth) {
    trace_event(tid, "ENTER", "solve_riddle", "depth=%d", depth);
    if (depth == 0) {
        trace_event(tid, "BRANCH", "solve_riddle", "choice=base_case");
        trace_event(tid, "EXIT", "solve_riddle", "depth=0 result=1");
        return 1;
    }

    trace_event(tid, "BRANCH", "solve_riddle", "choice=recursive");
    int result = depth * solve_riddle(tid, depth - 1);
    trace_event(tid, "EXIT", "solve_riddle", "depth=%d result=%d",
                depth, result);
    return result;
}

static void fight_zombie(int tid) {
    trace_event(tid, "ENTER", "fight_zombie", "");
    int zombie_hp = 3;
    for (int turn = 1; zombie_hp > 0; ++turn) {
        trace_event(tid, "LOOP", "fight_zombie", "turn=%d hp=%d",
                    turn, zombie_hp);
        zombie_hp -= 1;
        trace_event(tid, "LOCAL_WRITE", "zombie_hp", "value=%d", zombie_hp);
        pause_briefly();
    }
    trace_event(tid, "ZOMBIE_DEFEATED", "fight_zombie", "");
    add_treasure(tid, 20);
    trace_event(tid, "EXIT", "fight_zombie", "");
}

static void collect_potions(int tid, Ghost *ghost) {
    trace_event(tid, "ENTER", "collect_potions", "");
    int *mana_pointer = &ghost->mana;
    for (int i = 0; i < 3; ++i) {
        *mana_pointer += 5;
        trace_event(tid, "POINTER_WRITE", "ghost_mana",
                    "item=%d mana=%d", i + 1, *mana_pointer);
        pause_briefly();
    }
    add_treasure(tid, 5);
    trace_event(tid, "EXIT", "collect_potions", "mana=%d", ghost->mana);
}

static void explore_room(const WorkerArgs *worker, Ghost *ghost) {
    int tid = worker->id;
    trace_event(tid, "ENTER", "explore_room", "room=%s", worker->room);
    trace_event(tid, "ROOM_ENTER", worker->room, "ghost=%d", ghost->id);

    if (tid == 0) {
        trace_event(tid, "BRANCH", "explore_room", "choice=riddle");
        int reward = solve_riddle(tid, 3);
        add_treasure(tid, reward);
    } else if (tid == 1) {
        trace_event(tid, "BRANCH", "explore_room", "choice=zombie");
        fight_zombie(tid);
    } else {
        trace_event(tid, "BRANCH", "explore_room", "choice=potions");
        collect_potions(tid, ghost);
    }

    trace_event(tid, "ROOM_EXIT", worker->room, "ghost=%d", ghost->id);
    trace_event(tid, "EXIT", "explore_room", "room=%s", worker->room);
}

static void *worker_main(void *data) {
    const WorkerArgs *worker = data;
    int tid = worker->id;
    trace_event(tid, "THREAD_START", "worker_main", "room=%s", worker->room);
    trace_event(tid, "ENTER", "worker_main", "");

    Ghost *ghost = summon_ghost(tid);
    if (ghost == NULL) {
        trace_event(tid, "THREAD_END", "worker_main", "status=error");
        return NULL;
    }

    explore_room(worker, ghost);

#if DEMO_LEAK
    if (tid == 2) {
        // Intentionally do not free this allocation in optional demo mode.
        trace_event(tid, "LEAK_DEMO", "heap", "ghost=%d", ghost->id);
    } else {
        release_ghost(tid, ghost);
    }
#else
    release_ghost(tid, ghost);
#endif

    trace_event(tid, "EXIT", "worker_main", "");
    trace_event(tid, "THREAD_END", "worker_main", "status=ok");
    return NULL;
}

int main(void) {
    WorkerArgs workers[WORKER_COUNT] = {
        {0, "crypt"},
        {1, "graveyard"},
        {2, "potion_lab"}
    };
    pthread_t threads[WORKER_COUNT];
    bool created[WORKER_COUNT] = {false};

    trace_event(-1, "ENTER", "main", "workers=%d", WORKER_COUNT);
    for (int i = 0; i < WORKER_COUNT; ++i) {
        int rc = pthread_create(&threads[i], NULL, worker_main, &workers[i]);
        if (rc != 0) {
            trace_event(-1, "ERROR", "pthread_create", "tid=%d rc=%d", i, rc);
            continue;
        }
        created[i] = true;
        trace_event(-1, "THREAD_CREATED", "main", "child=%d", i);
    }

    for (int i = 0; i < WORKER_COUNT; ++i) {
        if (created[i]) {
            pthread_join(threads[i], NULL);
            trace_event(-1, "THREAD_JOINED", "main", "child=%d", i);
        }
    }

    printf("\nFinal treasure: %d (expected: 31)\n", shared_treasure);
    trace_event(-1, "EXIT", "main", "total=%d", shared_treasure);
    pthread_mutex_destroy(&treasure_mutex);
    pthread_mutex_destroy(&output_mutex);
    return 0;
}
