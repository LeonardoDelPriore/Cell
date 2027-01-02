/* Keep platform headers out of the interpreter and the portable Genome. */
#if defined(__linux__)
#define _POSIX_C_SOURCE 200809L
#include <unistd.h>
#elif defined(_WIN32)
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#endif
#include <stdio.h>
#include <string.h>

int replace_output(const char *from,const char *to) {
#ifdef _WIN32
    return MoveFileExA(from,to,MOVEFILE_REPLACE_EXISTING) ? 0 : -1;
#else
    return rename(from,to);
#endif
}

/* Find the installed standard library even through PATH or a symlink.
   An uninstalled build still uses the source tree in the working directory. */
const char *cli_root(char *path, size_t capacity) {
#if defined(_WIN32)
    DWORD length=GetModuleFileNameA(NULL,path,(DWORD)capacity);
    if (!length || length>=capacity) return NULL;
    char *slash=strrchr(path,'\\');
#elif defined(__linux__)
    ssize_t length=readlink("/proc/self/exe",path,capacity);
    if (length<0 || (size_t)length>=capacity) return NULL;
    path[length]=0;
    char *slash=strrchr(path,'/');
#else
    (void)path; (void)capacity;
    return ".";
#endif
#if defined(_WIN32) || defined(__linux__)
    if (!slash) return NULL;
    *slash=0;
    char marker[1400];
    if (snprintf(marker,sizeof marker,"%s/library/system.cell",path)>=(int)sizeof marker)
        return NULL;
    FILE *f=fopen(marker,"rb");
    if (!f) return ".";
    fclose(f);
    return path;
#endif
}
