/* CEL/3: stop-and-wait on a configured FIFO. The listener is loopback-only.
   Off-host connections terminate at the authenticated Node transport. */
#ifndef _WIN32
#define _POSIX_C_SOURCE 200809L
#endif
#include "cell.h"
#include <errno.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOGDI
#define BYTE WinByte
#define INPUT WinInput
#include <winsock2.h>
#include <windows.h>
#include <bcrypt.h>
typedef SOCKET Socket;
typedef int AddressSize;
#define BAD INVALID_SOCKET
#define close_socket closesocket
#else
#include <sys/socket.h>
#include <sys/select.h>
#include <sys/time.h>
#include <netinet/in.h>
#include <signal.h>
#include <unistd.h>
typedef int Socket;
typedef socklen_t AddressSize;
#define BAD (-1)
#define close_socket close
#endif

enum { HEADER=32, CLIENTS=64 };
typedef unsigned char Byte;
typedef struct { Byte id[16]; uint64_t seq; time_t updated; Buffer input,reply; V *image; uint64_t due; int active; } Session;
static bool random_id(Byte *p) {
#ifdef _WIN32
    return BCryptGenRandom(NULL,p,16,BCRYPT_USE_SYSTEM_PREFERRED_RNG)==0;
#else
    FILE *f=fopen("/dev/urandom","rb");
    if (!f) return false;
    bool ok=fread(p,1,16,f)==16;
    fclose(f); return ok;
#endif
}
static void timeout(Socket fd) {
#ifdef _WIN32
    DWORD limit=5000;
#else
    struct timeval limit={5,0};
#endif
    setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,(const char *)&limit,sizeof limit);
    setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,(const char *)&limit,sizeof limit);
}
static bool transfer(Socket fd, Byte *p, size_t n, bool writing) {
    while (n) {
        int count=(int)(n>65536 ? 65536 : n);
        int k=writing ? (int)send(fd,(char *)p,count,0) : (int)recv(fd,(char *)p,count,0);
#ifndef _WIN32
        if (k<0 && errno==EINTR) continue;
#endif
        if (k<=0) return false;
        n-=(size_t)k; p+=k;
    }
    return true;
}
static void put_be(Byte *p, uint64_t x, size_t n) {
    while (n) { p[--n]=(Byte)x; x>>=8; }
}
static uint64_t read_be(const Byte *p,size_t n) {
    uint64_t v=0;
    while (n--) v=(v<<8)|*p++;
    return v;
}
static bool send_frame(Socket fd,Byte *header,Buffer b) {
    put_be(header+4,b.len,4);
    return transfer(fd,header,HEADER,true) && transfer(fd,b.data,b.len,true);
}
static bool receive_frame(Socket fd,Byte *header,Buffer *b) {
    if (!transfer(fd,header,HEADER,false) || memcmp(header,"CEL\003",4)) return false;
    b->len=(size_t)read_be(header+4,4);
    if (!b->len || b->len>CELL_LIMIT) return false;
    b->data=allocate(b->len);
    return transfer(fd,b->data,b->len,false);
}
static V *fifo(V *s,uint64_t id,int field,uint64_t port) {
    return at(at(at(at(s,INSTANCES),id),field),port);
}
/* Stage device writes until the trial state and the reply are accepted.
   A retry replays the cached reply without touching the driver again. */
typedef struct { V *items; size_t bytes; bool failed; } DeviceWrites;
static void stage_output(const V *cell,const V *port,const V *value,void *context) {
    DeviceWrites *writes=context;
    if (!device_name(cell) || writes->failed) return;
    V *item=map(MAP);
    append(item,copy(at(cell,ID))); append(item,copy(port)); append(item,copy(value));
    Buffer encoded={0};
    if (!encode(item,false,&encoded) || encoded.len>CELL_LIMIT-writes->bytes) {
        writes->failed=true;
        drop(item);
    } else {
        writes->bytes+=encoded.len;
        append(writes->items,item);
    }
    free(encoded.data);
}
static V *dispatch(V *s,V *value,uint64_t in,uint64_t out,uint64_t input,uint64_t output,DeviceWrites *writes) {
    V *key=index_key(input);
    bool ok=send_input(at(at(s,INSTANCES),in),key,value);
    drop(key);
    if (!ok) return NULL;
    int result=run(s,10000,(Hooks){stage_output,NULL,writes});
    if (result<0 || result==1) return NULL;
    V *q=fifo(s,out,OUTPUTS,output), *answers=map(MAP);
    for (size_t i=0; i<COUNT(q); ++i) append(answers,copy(VAL(q,i)));
    if (q) set(at(at(at(s,INSTANCES),out),OUTPUTS),output,map(MAP));
    return answers;
}
/* Dedicated replica endpoint, never enabled by an ordinary FIFO listener. */
static uint64_t millis(void) {
#ifdef _WIN32
    return GetTickCount64();
#else
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC,&t);
    return (uint64_t)t.tv_sec*1000+t.tv_nsec/1000000;
#endif
}
static void pause_ms(unsigned n) {
#ifdef _WIN32
    Sleep(n);
#else
    struct timespec t={n/1000,(long)(n%1000)*1000000};
    nanosleep(&t,NULL);
#endif
}
static V *install_replica(const V *packet,const char *name) {
    V *cells=at(packet,CELLS), *genome=at(cells,1), *root=at(packet,ROOT_REF);
    if (!packet || packet->domain!=CODE || number(at(packet,FORMAT))!=1 ||
        !root || root->domain!=CELL_REF || number(root)!=1 || COUNT(cells)!=1 ||
        COUNT(at(packet,TISSUES)) || !genome || at(genome,ENDPOINT) || !COUNT(at(genome,KERNELS))) return NULL;
    V *p=map(PROGRAM);
    set(p,DOMAINS,map(MAP)); set(p,LINKS,map(MAP)); set(p,TISSUES,map(MAP)); set(p,CELLS,copy(cells));
    V *s=birth(p); drop(p);
    if (!s || !machine_identity(s,name)) { drop(s); return NULL; }
    V *c=at(at(s,INSTANCES),1);
    const unsigned fields[]={PARENT,ORIGIN_ID,EXPERIENCES,FITNESS_DATA,ANCESTRY};
    for (size_t j=0;j<sizeof fields/sizeof *fields;++j)
        if (at(genome,fields[j])) set(c,fields[j],copy(at(genome,fields[j])));
    for (int field=INPUTS;field<=OUTPUTS;++field) {
        V *ports=at(genome,field);
        for (size_t i=0;i<COUNT(ports);++i) put(at(c,field),copy(KEY(ports,i)),map(MAP));
    }
    return s;
}
static size_t backlog(V *cell) {
    V *ports=at(cell,OUTPUTS);
    size_t n=0;
    for (size_t i=0;i<COUNT(ports);++i) n+=COUNT(VAL(ports,i));
    return n;
}
static void advance_worker(Session *slot) {
    if (!slot->image || slot->active!=1 || slot->due>millis()) return;
    V *s=slot->image, *c=at(at(s,INSTANCES),1);
    if (backlog(c)>=256) return;
    /* One bounded scheduling turn per session, including disconnected ones.
       A virtual jump to the next timer becomes a real deadline here. */
    uint64_t before=number(at(s,CLOCK));
    slot->active=run(s,1,(Hooks){0});
    uint64_t delta=number(at(s,CLOCK))-before;
    if (delta>1) slot->due=millis()+delta;
}
static V *replica_command(Session *slot,V **trial,V *msg,const char *name,int *active) {
    unsigned action=(unsigned)number(at(msg,1));
    if (msg->domain!=MAP || !msg->dict || slot->active<0) return NULL;
    if (action==1) {
        if (slot->seq || !(*trial=install_replica(at(msg,2),name))) return NULL;
        *active=1;
    } else if (action==4) {
        drop(*trial); *trial=NULL; *active=0;
        V *ack=map(MAP); append(ack,index_key(0)); return ack;
    } else if (!*trial || (action!=2 && action!=3 && (action<5 || action>7))) return NULL;
    V *cell=at(at(*trial,INSTANCES),1);
    if (action>=5 && action<=7) {
        uint64_t tx=number(at(msg,2));
        bool ok=(action!=5 || !*active) && network_vote(*trial,action,tx,number(at(msg,3)));
        V *answer=map(MAP);
        append(answer,index_key(ok)); append(answer,index_key(tx));
        return answer;
    }
    if (at(*trial,FITNESS_TX)) return NULL;
    if (action==2) {
        if (!send_input(cell,at(msg,2),at(msg,3))) return NULL;
        *active=1;
    }
    V *result=map(MAP);
    append(result,index_key(*active));
    V *ports=at(cell,OUTPUTS);
    for (size_t i=0;i<COUNT(ports);++i) {
        V *q=VAL(ports,i);
        while (COUNT(q) && COUNT(result)<=64) {
            V *entry=map(MAP);
            append(entry,copy(KEY(ports,i))); append(entry,copy(VAL(q,0)));
            append(result,entry); erase(q,KEY(q,0));
        }
    }
    if (backlog(cell)) set(result,1,index_key(1));
    return result;
}
static void clear_session(Session *s) {
    drop(s->image); free(s->input.data); free(s->reply.data); memset(s,0,sizeof *s);
}
#include "fitness-journal.inc"
static void request(Socket fd, Session *sessions,V **state,const char *name,
                    uint64_t in,uint64_t out,uint64_t input,uint64_t output,Hooks hooks) {
    Byte h[HEADER];
    Buffer raw={0}, response={0};
    V *value=NULL,*result=NULL,*trial=NULL;
    DeviceWrites writes={0};
    if (!receive_frame(fd,h,&raw)) goto end;
    uint64_t seq=read_be(h+24,8);
    if (!seq) {
        result=map(MAP);
        set(result,1,blob(BRIDGE_TEXT,name,strlen(name)));
        const char *version=CELL_VERSION;
        set(result,2,blob(BRIDGE_TEXT,version,strlen(version)));
        if (!state) set(result,3,blob(BRIDGE_TEXT,"replica/1",9));
        if (encode(result,false,&response)) send_frame(fd,h,response);
        goto end;
    }
    Session *session=NULL,*released=NULL;
    size_t used=0;
    time_t now=time(NULL);
    for (int i=0; i<CLIENTS; ++i) {
        Session *slot=sessions+i;
        if (slot->seq && difftime(now,slot->updated)>300) {
            clear_session(slot);
        }
        used+=slot->input.len+slot->reply.len;
        if (!state && slot->seq && !slot->image && (!released || slot->updated<released->updated)) released=slot;
        if (!slot->seq && !session) session=slot;
        if (slot->seq && !memcmp(slot->id,h+8,16)) session=slot;
    }
    if (!session && released && seq==1) {
        used-=released->input.len+released->reply.len;
        clear_session(released);
        session=released;
    }
    if (!session) goto end;
    char path[4096]={0};
    if (!state && !replica_path(path,h+8)) goto end;
    if (*path && !session->seq && seq>1) {
        if (!restore_vote(session,path,h+8,name)) goto end;
        used+=session->input.len+session->reply.len;
    }
    if (session->seq==seq) {
        if (session->input.len==raw.len && !memcmp(session->input.data,raw.data,raw.len))
            send_frame(fd,h,session->reply);
        goto end;
    }
    if (seq!=session->seq+1) goto end;
    value=decode(raw.data,raw.len,false);
    if (!value) goto end;
    /* Stage state and the complete reply before committing either. */
    int active=session->active;
    trial=state ? copy(*state) : session->image ? copy(session->image) : NULL;
    writes.items=map(MAP);
    result=state ? dispatch(trial,value,in,out,input,output,&writes)
                 : replica_command(session,&trial,value,name,&active);
    if (writes.failed || !result || !encode(result,false,&response) ||
        used-session->input.len-session->reply.len+raw.len+response.len>4*CELL_LIMIT) goto end;
    if (*path) {
        unsigned action=(unsigned)number(at(value,1));
        if ((action==5 || action==6) && number(at(result,1))) {
            if (!save_vote(path,trial,seq,value,result)) goto end;
        } else if (action>=2 && action<=4 && !forget_record(path)) goto end;
        else if (action==7 && number(at(result,1)) && !forget_record(path)) goto end;
    }
    if (state) { drop(*state); *state=trial; }
    else { drop(session->image); session->image=trial; session->active=active; }
    trial=NULL;
    free(session->input.data); free(session->reply.data);
    memcpy(session->id,h+8,16); session->seq=seq; session->updated=now;
    session->input=raw; session->reply=response;
    raw.data=response.data=NULL;
    if (hooks.output) for (size_t i=0; i<writes.items->n; ++i) {
        V *item=VAL(writes.items,i);
        V *cell=get(at(*state,INSTANCES),at(item,1));
        if (cell) hooks.output(cell,at(item,2),at(item,3),hooks.ctx);
    }
    send_frame(fd,h,session->reply);
end:
    drop(writes.items); drop(trial); drop(value); drop(result);
    free(raw.data); free(response.data);
}
static struct sockaddr_in local_address(unsigned port) {
    struct sockaddr_in addr={0};
    addr.sin_family=AF_INET;
    addr.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    addr.sin_port=htons((unsigned short)port);
    return addr;
}
static int serve(V **state,unsigned port,const char *name,uint64_t in,uint64_t out,
                 uint64_t input,uint64_t output,Hooks hooks) {
    if (state && (!at(at(*state,INSTANCES),in) || !at(at(*state,INSTANCES),out))) return 1;
    Socket server=socket(AF_INET,SOCK_STREAM,0);
    if (server==BAD) return 1;
    struct sockaddr_in addr=local_address(port);
    AddressSize len=sizeof addr;
    if (bind(server,(struct sockaddr *)&addr,sizeof addr) || listen(server,16) ||
        getsockname(server,(struct sockaddr *)&addr,&len)) { close_socket(server); return 1; }
    printf("CEL/3 %s 127.0.0.1:%u\n",name,(unsigned)ntohs(addr.sin_port)); fflush(stdout);
    Session sessions[CLIENTS]={0};
    for (;;) {
        if (!state) {
            bool busy=false;
            for (int i=0;i<CLIENTS;++i) {
                Session *slot=sessions+i;
                if (slot->seq && difftime(time(NULL),slot->updated)>300) clear_session(slot);
                advance_worker(slot);
                if (slot->active==1) busy=true;
            }
            fd_set ready; FD_ZERO(&ready); FD_SET(server,&ready);
            struct timeval interval={0,busy?1000:100000};
            int n=select((int)server+1,&ready,NULL,NULL,&interval);
            if (!n) continue;
            if (n<0) break;
        }
        Socket fd=accept(server,NULL,NULL);
        if (fd==BAD) break;
        timeout(fd); request(fd,sessions,state,name,in,out,input,output,hooks);
        close_socket(fd);
    }
    for (int j=0;j<CLIENTS;++j) clear_session(sessions+j);
    close_socket(server);
    return 1;
}
static V *exchange(unsigned port,Byte *h,const V *item) {
    Buffer raw={0};
    if (!encode(item,false,&raw)) return NULL;
    V *answers=NULL;
    for (int attempt=0; attempt<3 && !answers; ++attempt) {
        Socket fd=socket(AF_INET,SOCK_STREAM,0);
        if (fd==BAD) break;
        timeout(fd);
        struct sockaddr_in addr=local_address(port);
        Byte reply[HEADER];
        Buffer b={0};
        if (!connect(fd,(struct sockaddr *)&addr,sizeof addr) && send_frame(fd,h,raw) &&
            receive_frame(fd,reply,&b) && !memcmp(reply+8,h+8,24)) {
            answers=decode(b.data,b.len,false);
            if (answers && (answers->domain!=MAP || !answers->dict)) { drop(answers); answers=NULL; }
        }
        free(b.data); close_socket(fd);
    }
    free(raw.data);
    return answers;
}
/* Only a confirmed response consumes the corresponding output entry. */
static int forward(V *s,unsigned port,uint64_t source,uint64_t output,uint64_t sink,Hooks hooks) {
    V *destination=sink ? at(at(s,INSTANCES),sink) : NULL;
    if (!port || (sink && !destination) || !at(at(s,INSTANCES),source)) return 1;
    V *fs=at(destination,FRAME);
    for (size_t i=0; i<COUNT(fs); ++i) set(VAL(fs,i),STATUS,index_key(ASLEEP));
    Byte h[HEADER]={'C','E','L',3};
    if (!random_id(h+8)) return 1;
    int rc=run(s,10000,hooks);
    if (rc<0 || rc==1) return 1;
    uint64_t seq=0;
    for (;;) {
        V *q=fifo(s,source,OUTPUTS,output);
        if (!COUNT(q)) return 0;
        if (++seq>10000) return 1;
        put_be(h+24,seq,8);
        V *answers=exchange(port,h,VAL(q,0));
        if (!answers) return 1;
        erase(q,KEY(q,0));
        for (size_t i=0; i<answers->n; ++i) {
            V *x=VAL(answers,i);
            if (destination) {
                V *key=index_key(1);
                send_input(destination,key,x); drop(key);
            } else {
                char *text=device_text(x);
                puts(text); free(text);
            }
        }
        drop(answers);
        if (destination) {
            rc=run(s,10000,hooks);
            if (rc<0 || rc==1) return 1;
        }
    }
}
typedef struct {
    uint64_t id,seq;
    unsigned port;
    Byte header[HEADER];
    int active;
} Link;
static V *rpc(Link *link,V *msg) {
    put_be(link->header+24,++link->seq,8);
    V *reply=exchange(link->port,link->header,msg);
    drop(msg);
    return reply;
}
typedef struct { Link *links; uint64_t epoch,events; unsigned changed,aborted; const char *journal; V *args; bool logged; } Council;

static int vote_call(Link *link,unsigned action,uint64_t tx,uint64_t pc) {
    V *msg=map(MAP);
    append(msg,index_key(action)); append(msg,index_key(tx)); append(msg,index_key(pc));
    V *reply=rpc(link,copy(msg));
    for (unsigned retry=0;!reply && retry<4;++retry) {
        pause_ms(100u<<retry);
        reply=exchange(link->port,link->header,msg);
    }
    drop(msg);
    int ok=at(reply,1) && number(at(reply,2))==tx ? (number(at(reply,1))==1) : -1;
    drop(reply);
    return ok;
}
static V *arguments_image(int argc,char **argv) {
    V *args=map(MAP);
    for (int j=3;j<argc;++j) append(args,blob(BRIDGE_TEXT,argv[j],strlen(argv[j])));
    return args;
}
static bool log_commit(Council *c,V *cut,Link **ready,unsigned count) {
    if (!c->journal) return true;
    V *rec=map(MAP), *rows=map(MAP);
    set(rec,1,copy(cut)); set(rec,2,copy(c->args)); set(rec,3,index_key(c->epoch));
    set(rec,4,index_key(c->events)); set(rec,5,rows);
    for (int i=0;i<CLIENTS && c->links[i].id;++i) {
        Link *link=c->links+i;
        V *row=map(MAP); append(rows,row);
        set(row,1,index_key(link->id)); set(row,2,index_key(link->seq));
        for (int j=0;j<4;++j) set(row,3+j,index_key(read_be(link->header+8+4*j,4)));
        for (unsigned j=0;j<count;++j) if (link==ready[j]) set(row,7,index_key(1));
    }
    bool ok=write_record(c->journal,rec);
    drop(rec);
    if (ok) c->logged=true;
    return ok;
}
/* Replay the exact original CEL/3 sequence for every participant, including
   peers whose ACK may have been lost. The worker caches the reply. */
static int recover_commit(Council *c,V **state) {
    if (!c->journal) return 0;
    FILE *f=fopen(c->journal,"rb");
    if (!f) return errno==ENOENT ? 0 : -1;
    fclose(f);
    V *rec=load_binary(c->journal), *cut=at(rec,1), *rows=at(rec,5);
    int status=-1;
    if (!network_image_valid(cut) || !equal(at(rec,2),c->args,true) ||
        !equal(at(cut,PROGRAM_IMAGE),at(*state,PROGRAM_IMAGE),true) ||
        !equal(at(cut,PEERS),at(*state,PEERS),true) || !COUNT(rows) || COUNT(rows)>CLIENTS) goto done;
    c->epoch=number(at(rec,3)); c->events=number(at(rec,4));
    for (size_t i=0;i<COUNT(rows);++i) {
        V *row=VAL(rows,i);
        Link *link=c->links+i;
        link->id=number(at(row,1)); link->seq=number(at(row,2));
        V *cell=get(at(cut,INSTANCES),at(row,1));
        if (!link->id || !link->seq || !at(cell,REMOTE_TO)) goto done;
        link->port=(unsigned)number(get(at(cut,PEERS),at(cell,REMOTE_TO)));
        if (!link->port) goto done;
        memcpy(link->header,"CEL\003",4);
        for (int j=0;j<4;++j) put_be(link->header+8+4*j,number(at(row,3+j)),4);
        if (at(row,7)) {
            if (vote_call(link,6,c->epoch,number(at(cut,FITNESS_PC)))!=1) goto done;
            ++c->changed;
        }
    }
    if (!c->changed || !forget_record(c->journal)) goto done;
    drop(*state); *state=copy(cut);
    fprintf(stderr,"Fitness recovered=%u\n",c->changed);
    status=1;
done:
    drop(rec);
    return status;
}
static int coordinate(V *s,V *candidate,void *context) {
    Council *c=context;
    uint64_t epoch=++c->epoch, pc=number(at(candidate,FITNESS_PC));
    Link *ready[CLIENTS];
    unsigned count=0;
    int decision=1;
    V *cells=at(s,INSTANCES);
    for (size_t j=0;j<COUNT(cells);++j) {
        V *cell=VAL(cells,j), *winner=get(at(candidate,INSTANCES),KEY(cells,j));
        if (!at(cell,REMOTE_TO) || equal(at(cell,KERNELS),at(winner,KERNELS),true)) continue;
        Link *peer=NULL;
        for (int i=0;i<CLIENTS;++i)
            if (c->links[i].id==number(at(cell,ID))) peer=c->links+i;
        if (!peer || peer->active || count==CLIENTS) { decision=0; break; }
        decision=vote_call(peer,5,epoch,pc);
        if (decision!=1) break;
        ready[count++]=peer;
    }
    /* After deciding, finish the same phase on every reachable participant.
       Never resume delivery with an uncertain commit. */
    if (decision==1 && !log_commit(c,candidate,ready,count)) {
        fputs("Fitness journal write failed, delivery stopped\n",stderr);
        return -1;
    }
    unsigned phase=decision==1 ? 6 : 7;
    for (unsigned j=0;j<count;++j)
        if (vote_call(ready[j],phase,epoch,pc)!=1) decision=-1;
    if (decision==1) c->changed+=count;
    else ++c->aborted;
    return decision;
}
static bool check_peer(unsigned port,const char *name) {
    Byte h[HEADER]={'C','E','L',3};
    V *empty=null_value(), *answer=exchange(port,h,empty);
    V *expected=blob(BRIDGE_TEXT,name,strlen(name)), *cap=blob(BRIDGE_TEXT,"replica/1",9);
    bool ok=equal(at(answer,1),expected,false) && equal(at(answer,3),cap,false);
    drop(answer); drop(empty); drop(expected); drop(cap);
    return ok;
}
static bool pump(V *s,V *cell,Link *link,bool *progress,V *sample) {
    V *msg=map(MAP), *sent=NULL, *key=NULL;
    if (!link->seq) {
        memcpy(link->header,"CEL\003",4);
        V *ref=num(CELL_REF,number(at(cell,ID))), *packet=pack_graph(s,ref,false);
        drop(ref);
        if (!packet || !random_id(link->header+8)) { drop(packet); drop(msg); return false; }
        append(msg,index_key(1)); append(msg,packet);
    } else {
        V *inputs=at(cell,INPUTS);
        for (size_t i=0;i<COUNT(inputs);++i) if (COUNT(VAL(inputs,i))) {
            sent=VAL(inputs,i); key=KEY(inputs,i);
            append(msg,index_key(2)); append(msg,copy(KEY(inputs,i))); append(msg,copy(VAL(sent,0)));
            break;
        }
        if (!sent) {
            if (link->active!=1) { drop(msg); return true; }
            append(msg,index_key(3));
        }
    }
    V *answer=rpc(link,msg);
    if (!at(answer,1) || number(at(answer,1))>2) { drop(answer); return false; }
    link->active=(int)number(at(answer,1));
    if (sample) network_receipt(sample,cell,key,sent ? VAL(sent,0) : NULL,answer);
    if (sent) { erase(sent,KEY(sent,0)); *progress=true; }
    for (size_t j=1;j<COUNT(answer);++j) {
        V *event=VAL(answer,j);
        if (!remote_output(cell,at(event,1),at(event,2))) { drop(answer); return false; }
        *progress=true;
    }
    drop(answer);
    return true;
}
static bool drive(V *s,Link *links,Hooks hooks,V *sample) {
    for (unsigned round=0;round<100000;++round) {
        int rc=network_run(s,1,hooks,sample);
        if (rc<0) return false;
        bool progress=rc==1,busy=false;
        V *cells=at(s,INSTANCES);
        for (size_t i=0;i<COUNT(cells);++i) {
            V *cell=VAL(cells,i), *target=at(cell,REMOTE_TO);
            if (!target) continue;
            uint64_t id=number(at(cell,ID));
            int j=0;
            while (j<CLIENTS && links[j].id && links[j].id!=id) ++j;
            if (j==CLIENTS) return false;
            Link *link=links+j;
            link->id=id;
            link->port=(unsigned)number(get(at(s,PEERS),target));
            if (!pump(s,cell,link,&progress,sample)) return false;
            if (link->active==1) busy=true;
        }
        if (!progress && !busy) return true;
        if (!progress) pause_ms(3);
    }
    return false;
}
static int distributed(int argc,char **argv,V *program,Hooks hooks) {
    if (argc<6 || argc%2) return 2;
    V *s=birth(program), *one=index_key(1);
    Link links[CLIENTS]={0};
    Council council={.links=links,.journal=getenv("CELL_FITNESS_JOURNAL"),.args=arguments_image(argc,argv)};
    if (council.journal && !*council.journal) council.journal=NULL;
    int result=1;
    if (!machine_identity(s,argv[3])) goto end;
    V *peers=map(MAP); set(s,PEERS,peers);
    int i=4;
    for (;i<argc && strncmp(argv[i],"--",2);i+=2) {
        char *endptr;
        unsigned long port=strtoul(argv[i+1],&endptr,10);
        V *name=machine_string(argv[i]);
        if (!COUNT(name) || equal(name,at(s,HOST_NAME),false) || get(peers,name) ||
            *endptr || !port || port>65535 || !check_peer((unsigned)port,argv[i])) {
            fprintf(stderr,"Replica peer unavailable or identity mismatch: %s\n",argv[i]);
            drop(name); goto end;
        }
        put(peers,name,index_key(port));
    }
    if (!COUNT(peers)) goto end;
    int recovered=recover_commit(&council,&s);
    if (recovered<0) { fputs("Fitness journal unresolved or incompatible\n",stderr); goto end; }
    if (!recovered && !drive(s,links,hooks,NULL)) goto end;
    uint64_t skip=council.events;
    for (;i<argc;i+=2) {
        const unsigned char *p=(const unsigned char *)argv[i+1];
        const char *device=!strcmp(argv[i],"--keyboard") ? "KEYBOARD" :
            !strcmp(argv[i],"--input") ? "NATURAL" : !strcmp(argv[i],"--mouse") ? "MOUSE" : NULL;
        if (!device) goto end;
        while (*p) {
            V *value;
            if (!strcmp(device,"KEYBOARD")) value=cell_character(&p);
            else {
                value=!strcmp(device,"MOUSE") ? blob(BRIDGE_TEXT,p,strlen((const char *)p)) :
                    numeric_literal((const char *)p);
                p+=strlen((const char *)p);
            }
            if (!value) goto end;
            if (skip) { --skip; drop(value); continue; }
            ++council.events;
            size_t count=device_push(s,device,one,value); drop(value);
            V *sample=count && network_enabled() ? network_begin(s) : NULL;
            if (!count || !drive(s,links,hooks,sample)) { drop(sample); goto end; }
            if (network_coordinate(s,sample,coordinate,&council)<0) {
                fprintf(stderr,"Fitness transaction uncertain, delivery stopped\n"); goto end;
            }
            if (council.logged && !forget_record(council.journal)) goto end;
            council.logged=false;
        }
    }
    result=0;
end:
    if (!result && at(s,LIVE_FITNESS)) {
        V *live=at(s,LIVE_FITNESS);
        if (council.epoch) fprintf(stderr,"Fitness coordinated=%u aborted=%u\n",council.changed,council.aborted);
        fprintf(stderr,"Live Fitness plan=%llu windows=%llu remote=%llu\n",
            (unsigned long long)number(at(live,9)),(unsigned long long)number(at(live,10)),
            (unsigned long long)number(at(live,8)));
    }
    if (!result) for (int j=0;j<CLIENTS && links[j].id;++j) {
        V *msg=map(MAP); append(msg,index_key(4)); drop(rpc(links+j,msg));
    }
    drop(council.args); drop(one); drop(s);
    return result;
}
int replica_cli(int argc,char **argv,V *program,Hooks hooks) {
#ifdef _WIN32
    WSADATA data;
    if (WSAStartup(MAKEWORD(2,2),&data)) return 1;
#else
    signal(SIGPIPE,SIG_IGN);
#endif
    int rc=2;
    if (program) rc=distributed(argc,argv,program,hooks);
    else if (argc==4 && *argv[2] && *argv[3] && strlen(argv[3])<=128) {
        char *end;
        unsigned long port=strtoul(argv[2],&end,10);
        if (!*end && port<=65535) rc=serve(NULL,(unsigned)port,argv[3],0,0,0,0,hooks);
    }
#ifdef _WIN32
    WSACleanup();
#endif
    if (rc) fputs("CEL/3 replica failed\n",stderr);
    return rc;
}
int bridge_cli(int argc,char **argv,V *program,Hooks hooks) {
    bool listen_mode=!strcmp(argv[1],"serve");
    if (argc<(listen_mode ? 5 : 4) || argc>(listen_mode ? 9 : 7)) return 2;
    uint64_t args[]={0,1,1,1,1};
    if (!listen_mode) args[3]=0;
    for (int i=3;i<argc;++i) {
        if (listen_mode && i==4) continue;
        char *end;
        errno=0;
        uint64_t value=strtoull(argv[i],&end,10);
        if (!*argv[i] || *end || *argv[i]=='-' || errno) return 2;
        args[i==3 ? 0 : i-(listen_mode ? 4 : 3)]=value;
    }
    if (args[0]>65535) return 2;
    /* A server inlet or a forward reply is already linked to a peer. */
    V *s=birth_with_inlet(program,listen_mode ? args[1] : args[3]);
    if (!s) return 1;
    if (listen_mode && !machine_identity(s,argv[4])) { drop(s); return 1; }
#ifdef _WIN32
    WSADATA data;
    if (WSAStartup(MAKEWORD(2,2),&data)) { drop(s); return 1; }
#else
    signal(SIGPIPE,SIG_IGN);
#endif
    int rc=listen_mode ? serve(&s,(unsigned)args[0],argv[4],args[1],args[2],args[3],args[4],hooks) :
        forward(s,(unsigned)args[0],args[1],args[2],args[3],hooks);
    if (rc) fputs("CEL/3 bridge failed\n",stderr);
    drop(s);
#ifdef _WIN32
    WSACleanup();
#endif
    return rc;
}
