/* Persist only the quiet cut around a Fitness decision. Never serialize
   sockets or C structs. A new complete record replaces the previous one. */
#ifdef _WIN32
#include <io.h>
#else
#include <fcntl.h>
#include <sys/stat.h>
#endif
static bool sync_parent(const char *path) {
#ifdef _WIN32
    (void)path;
    return true;
#else
    char *dir=strdup(path);
    if (!dir) return false;
    char *slash=strrchr(dir,'/');
    if (slash) slash[slash==dir]=0;
    int fd=open(slash ? dir : ".",O_RDONLY);
    free(dir);
    if (fd<0) return false;
    int rc=fsync(fd);
    close(fd);
    return !rc;
#endif
}
static bool forget_record(const char *path) {
    return remove(path)==0 ? sync_parent(path) : errno==ENOENT;
}
static bool write_record(const char *path,const V *record) {
    Buffer b={0};
    if (!encode(record,true,&b)) return false;
    char tmp[4096];
    Byte random[16];
    if (!random_id(random) || snprintf(tmp,sizeof tmp,"%s.%08x.tmp",path,
        (unsigned)read_be(random,4))>=(int)sizeof tmp) { free(b.data); return false; }
#ifdef _WIN32
    FILE *f=fopen(tmp,"wbx");
#else
    int fd=open(tmp,O_CREAT|O_EXCL|O_WRONLY,0600);
    FILE *f=fd<0 ? NULL : fdopen(fd,"wb");
    if (!f && fd>=0) close(fd);
#endif
    bool ok=f && fwrite(b.data,1,b.len,f)==b.len && !fflush(f);
    free(b.data);
#ifdef _WIN32
    if (ok) ok=!_commit(_fileno(f));
#else
    if (ok) ok=!fsync(fileno(f));
#endif
    if (f && fclose(f)) ok=false;
#ifdef _WIN32
    if (ok) ok=MoveFileExA(tmp,path,MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH)!=0;
#else
    if (ok) ok=rename(tmp,path)==0;
#endif
    if (!ok && f) remove(tmp);
    return ok && sync_parent(path);
}
static bool replica_path(char *path,const Byte *id) {
    const char *dir=getenv("CELL_FITNESS_STORE");
    path[0]=0;
    if (!dir || !*dir) return true;
    if (strlen(dir)>4000) return false;
    int n=sprintf(path,"%s/fitness-",dir);
    for (int j=0;j<16;++j) n+=sprintf(path+n,"%02x",id[j]);
    strcpy(path+n,".cellg");
    return true;
}
static bool restore_vote(Session *slot,const char *path,const Byte *id,const char *name) {
    V *record=load_binary(path);
    if (!record) return false;
    V *image=at(record,1), *host=machine_string(name);
    bool ok=network_image_valid(image) && equal(host,at(image,HOST_NAME),true) &&
        number(at(record,2)) && encode(at(record,3),false,&slot->input) &&
        encode(at(record,4),false,&slot->reply);
    if (ok) {
        slot->image=copy(image); slot->seq=number(at(record,2));
        slot->updated=time(NULL); memcpy(slot->id,id,16);
    } else clear_session(slot);
    drop(record); drop(host);
    return ok;
}
static bool save_vote(const char *path,V *trial,uint64_t seq,V *request,V *answer) {
    V *record=map(MAP);
    set(record,1,copy(trial)); set(record,2,index_key(seq));
    set(record,3,copy(request)); set(record,4,copy(answer));
    bool ok=write_record(path,record);
    drop(record);
    return ok;
}
