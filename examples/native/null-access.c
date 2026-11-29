/* Intentionally fails under the local clang + LLDB bridge.
 * Step through the call to see the NULL pit; rewind to restore the floor.
 * The browser's C-subset interpreter does not support pointer dereferences.
 */
#include <stddef.h>

int read_value(volatile int *pointer) {
    return *pointer;
}

int main(void) {
    volatile int *pointer = NULL;
    return read_value(pointer);
}
