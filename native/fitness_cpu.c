#include <stdint.h>
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
uint64_t fitness_cpu_us(void) {
    FILETIME created, exited, kernel, user;
    if (!GetProcessTimes(GetCurrentProcess(),&created,&exited,&kernel,&user)) return 0;
    uint64_t k=((uint64_t)kernel.dwHighDateTime<<32)|kernel.dwLowDateTime;
    uint64_t u=((uint64_t)user.dwHighDateTime<<32)|user.dwLowDateTime;
    return (k+u)/10;
}
#else
#include <time.h>
uint64_t fitness_cpu_us(void) {
    clock_t ticks=clock();
    return ticks==(clock_t)-1 ? 0 : (uint64_t)((double)ticks*1000000/CLOCKS_PER_SEC);
}
#endif
