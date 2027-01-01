#include "cell.h"
#include <string.h>
#include <stdlib.h>

/* Text rendering belongs to the terminal adapter. */
char *device_text(const V *v) {
    if (v && v->domain==STREAM_VALUE && v->dict) {
        char *out=allocate(4*v->n+1);
        size_t used=0;
        for (size_t i=0;i<v->n;++i) {
            V *ch=VAL(v,i);
            if (ch->domain!=CHAR_VALUE || ch->dict) continue;
            char *part=numeric_text(ch);
            size_t len=strlen(part);
            memcpy(out+used,part,len); used+=len; free(part);
        }
        out[used]=0;
        return out;
    }
    return numeric_text(v);
}

/* Stable CELL/1 IDs. Extensions carry the symbolic name, never a pointer. */
static const char *const names[]={NULL,"VIDEO","AUDIO","PRINTER","KEYBOARD","MOUSE","NATURAL"};

static bool valid_name(const char *s) {
    if (!s || *s<'A' || *s>'Z' || strlen(s)>63) return false;
    for (; *s; ++s)
        if (!(*s>='A' && *s<='Z') && !(*s>='0' && *s<='9') && *s!='_') return false;
    return true;
}
V *device_endpoint(const char *name) {
    if (!valid_name(name)) return NULL;
    for (size_t i=1; i<sizeof names/sizeof *names; ++i)
        if (!strcmp(names[i],name)) return num(DEVICE,i);
    return blob(DEVICE,name,strlen(name)+1);
}
const char *device_name(const V *cell) {
    const V *v=at(cell,ENDPOINT);
    if (!v || v->domain!=DEVICE || v->dict || !v->n) return NULL;
    if (v->n==1 && v->data[0]<sizeof names/sizeof *names) return names[v->data[0]];
    const char *s=(const char *)v->data;
    if (v->n>64 || s[v->n-1] || strlen(s)!=v->n-1 || !valid_name(s)) return NULL;
    return s;
}
bool device_source(const V *cell) {
    const char *name=device_name(cell);
    return name && (!strcmp(name,"KEYBOARD") || !strcmp(name,"MOUSE") || !strcmp(name,"NATURAL") || !strcmp(name,"STORAGE_READ"));
}
size_t device_push(V *image,const char *name,const V *port,const V *value) {
    if (!image || image->domain!=STATE_IMAGE || !valid_name(name) || !port || !value) return 0;
    V *cells=at(image,INSTANCES);
    size_t sent=0;
    for (size_t i=0; i<COUNT(cells); ++i) {
        V *cell=VAL(cells,i);
        const char *target=device_name(cell);
        if (target && !strcmp(target,name) && send_input(cell,port,value)) ++sent;
    }
    return sent;
}
typedef struct { Hooks hooks; const CellDriver *drivers; size_t count; } Dispatch;
static void route(const V *cell,const V *port,const V *value,void *user) {
    Dispatch *d=user;
    const char *name=device_name(cell);
    if (name) for (size_t i=0; i<d->count; ++i) {
        const CellDriver *driver=&d->drivers[i];
        if (!strcmp(driver->name,name)) {
            driver->write(cell,port,value,driver->context);
            return;
        }
    }
    if (d->hooks.output) d->hooks.output(cell,port,value,d->hooks.ctx);
}
static void alarm_event(const V *c,const V *k,const V *v,void *user) {
    Dispatch *d=user;
    if (d->hooks.alarm) d->hooks.alarm(c,k,v,d->hooks.ctx);
}
int run_devices(V *image,uint64_t budget,Hooks hooks,const CellDriver *drivers,size_t count) {
    if (count && !drivers) return -1;
    for (size_t i=0; i<count; ++i) {
        if (!valid_name(drivers[i].name) || !drivers[i].write) return -1;
        for (size_t j=0; j<i; ++j) if (!strcmp(drivers[i].name,drivers[j].name)) return -1;
    }
    Dispatch d={hooks,drivers,count};
    V *sample=network_enabled() ? network_begin(image) : NULL;
    int rc=network_run(image,budget,(Hooks){route,alarm_event,&d},sample);
    if (rc==0) network_finish(image,sample);
    else {
        drop(sample);
        if (at(image,LIVE_FITNESS)) set(at(image,LIVE_FITNESS),1,index_key(0));
    }
    return rc;
}
