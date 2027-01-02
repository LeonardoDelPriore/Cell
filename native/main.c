#include "cell.h"
#include <stdlib.h>
#include <string.h>
#include <inttypes.h>

const char *cli_root(char *path, size_t capacity);

static void output(const V *cell, const V *key, const V *value, void *ctx) {
    (void)key; (void)ctx;
    const char *name=device_name(cell);
    if (!name) return;
    if (!strcmp(name,"VIDEO") && value->domain==OBJECT && value->dict) {
        for (size_t i=0; i<value->n; ++i) {
            V *symbol=at(VAL(value,i),1);
            if (symbol && symbol->domain==CHAR_VALUE) {
                char *text=numeric_text(symbol); fputs(text,stdout); free(text);
            } else putchar((int)number(symbol));
        }
        putchar('\n');
    } else {
        char *text=device_text(value);
        if (strcmp(name,"VIDEO")) printf("%s ",name);
        puts(text);
        free(text);
    }
    fflush(stdout);
}
/* Deterministic scheduler clock, independent of host playback speed. */
static void trace_device(const V *cell,const V *port,const V *value,void *context) {
    const char *name=device_name(cell);
    if (!name) return;
    if (!strcmp(name,"VIDEO")) {
        printf("%" PRIu64 "\t%s\t%" PRIu64 "\t",number(at(context,CLOCK)),name,number(at(cell,ID)));
        output(cell,port,value,NULL);
        return;
    }
    char *text=device_text(value);
    printf("%" PRIu64 "\t%s\t%" PRIu64 "\t%s\n",
           number(at(context,CLOCK)),name,number(at(cell,ID)),text);
    free(text);
}
static const CellDriver console_drivers[]={
    {"VIDEO",output,NULL},{"PRINTER",output,NULL},{"AUDIO",output,NULL}
};
static int schedule(V *s,uint64_t budget,Hooks hooks) {
    return run_devices(s,budget,hooks,console_drivers,sizeof console_drivers/sizeof *console_drivers);
}
static void alarm_event(const V *,const V *,const V *,void *);
#include "storage.inc"
static bool event(V *s,const char *name,V *value,Hooks hooks) {
    V *port=index_key(1);
    size_t count=device_push(s,name,port,value);
    drop(port); drop(value);
    if (!count) return false;
    int rc=schedule(s,10000,hooks);
    return rc==0 || rc==2;
}
static void report_dream(V *s);
static bool events(V *s,int argc,char **argv,Hooks hooks) {
    if (!s || argc<5 || argc%2==0) return false;
    int rc=schedule(s,10000,hooks);
    if (rc!=0 && rc!=2) return false;
    for (int i=3; i<argc; i+=2) {
        const char *arg=argv[i+1];
        if (!strcmp(argv[i],"--keyboard")) {
            const unsigned char *p=(const unsigned char *)arg;
            while (*p) if (!event(s,"KEYBOARD",cell_character(&p),hooks)) return false;
        } else if (!strcmp(argv[i],"--mouse")) {
            if (!event(s,"MOUSE",blob(BRIDGE_TEXT,arg,strlen(arg)),hooks)) return false;
        } else if (!strcmp(argv[i],"--input")) {
            if (!*arg || strspn(arg,"0123456789")!=strlen(arg)) return false;
            unsigned long n=strtoul(arg,NULL,10);
            if (n>1000 || !event(s,"NATURAL",index_key(n),hooks)) return false;
        } else return false;
    }
    V *live=at(s,LIVE_FITNESS);
    if (live) fprintf(stderr,"Live Fitness plan=%" PRIu64 " windows=%" PRIu64 "\n",
                      number(at(live,9)),number(at(live,10)));
    report_dream(s);
    return true;
}
static void report_dream(V *s) {
    if (getenv("CELL_DREAM_REPORT")) {
        V *cells=at(s,INSTANCES);
        for (size_t i=0;i<COUNT(cells);i++) {
            V *c=VAL(cells,i), *m=at(c,DREAM_MODEL), *report=at(c,EVOLUTION);
            if (m) fprintf(stderr,"Dream cell=%" PRIu64 " checks=%" PRIu64 " correct=%" PRIu64
                " anticipated=%" PRIu64 " hits=%" PRIu64 " computed=%" PRIu64 "\n",
                number(at(c,ID)),number(at(m,DREAM_CHECKS)),number(at(m,DREAM_CORRECT)),
                number(at(m,DREAM_ANTICIPATED)),number(at(m,DREAM_HITS)),number(at(m,DREAM_COMPUTED)));
            if (report) fprintf(stderr,"Fitness cell=%" PRIu64 " tested=%" PRIu64 " before=%" PRIu64
                " after=%" PRIu64 " accepted=%" PRIu64 " cpu_us=%" PRIu64 "/%" PRIu64
                " bytes=%" PRIu64 "/%" PRIu64 " fifo=%" PRIu64 "/%" PRIu64
                " variants=%" PRIu64 " backlog=%" PRIu64 " kernels=%" PRIu64 " barriers=%" PRIu64 "\n",number(at(c,ID)),number(at(report,1)),
                number(at(report,2)),number(at(report,3)),number(at(report,4)),
                number(at(report,5)),number(at(report,6)),number(at(report,7)),number(at(report,8)),
                number(at(report,9)),number(at(report,10)),number(at(report,11)),number(at(report,12)),number(at(report,13)),number(at(report,14)));
        }
    }
}
static void alarm_event(const V *c, const V *k, const V *v, void *ctx) {
    (void)ctx;
    fprintf(stderr,"ANOMALY cell=%" PRIu64 " kernel=%" PRIu64 " code=%" PRIu64
            " primitive=%" PRIu64 "\n",number(at(c,ID)),number(k),number(at(v,1)),number(at(v,2)));
}
int main(int argc, char **argv) {
    if (argc==2 && !strcmp(argv[1],"--version")) {
        puts("Cell " CELL_VERSION " (C17, CELL/1)");
        return 0;
    }
    if (argc<3) {
        bool help=argc==2 && !strcmp(argv[1],"--help");
        fputs("cell04 --version\n"
              "cell04 worker PORT NAME\n"
              "cell04 distributed FILE.cellg NAME PEER PORT [PEER PORT ...] [--keyboard TEXT]\n"
              "cell04 serve FILE.cellg PORT NAME [IN_CELL OUT_CELL IN_PORT OUT_PORT]\n"
              "cell04 forward FILE.cellg PORT [OUT_CELL OUT_PORT REPLY_CELL]\n"
              "cell04 compile FILE.cell FILE.cellg [ROOT]\n"
              "cell04 storage FILE.cellg INPUT.txt OUTPUT.txt\n"
              "cell04 events FILE.cellg [--keyboard TEXT] [--mouse EVENT] [--input N]\n"
              "cell04 trace FILE.cellg ROUNDS [UTC_MS]\n"
              "cell04 inspect FILE\ncell04 run FILE.cellg [SNAPSHOT [ROUNDS]]\n"
              "cell04 resume SNAPSHOT [NEW_SNAPSHOT [ROUNDS]]\n"
              "ROOT contains devices/ and library/. Default: installed CLI directory or source tree.\n",
              help ? stdout : stderr);
        return help ? 0 : 2;
    }
    if (!strcmp(argv[1],"compile") && (argc==4 || argc==5)) {
        char path[1280];
        const char *root=argc==5 ? argv[4] : cli_root(path,sizeof path);
        if (!root || strlen(root)>=sizeof path) {
            fputs("Cannot locate libraries. Specify a valid ROOT.\n",stderr);
            return 1;
        }
        V *p=compile_file(argv[2],root);
        bool ok=p && save_binary(argv[3],p);
        drop(p);
        if (!ok) fputs("Compilation failed\n",stderr);
        return ok ? 0 : 1;
    }
    if (!strcmp(argv[1],"worker")) return replica_cli(argc,argv,NULL,(Hooks){0});
    V *v=load_binary(argv[2]);
    if (!v) { fputs("Invalid CELL file\n",stderr); return 1; }
    int result=0;
    if (!strcmp(argv[1],"distributed")) {
        result=replica_cli(argc,argv,v,(Hooks){output,alarm_event,NULL});
    } else if (!strcmp(argv[1],"serve") || !strcmp(argv[1],"forward")) {
        result=bridge_cli(argc,argv,v,(Hooks){output,alarm_event,NULL});
    } else if (!strcmp(argv[1],"storage") && argc==5) {
        result=storage_run(v,argv[3],argv[4]);
    } else if (!strcmp(argv[1],"trace") && (argc==4 || argc==5)) {
        V *image=birth(v);
        /* Freeze TIME for replay. DELAY still uses scheduler ticks. */
        if (image && argc==5) {
            if (!*argv[4] || strlen(argv[4])>14 || strspn(argv[4],"0123456789")!=strlen(argv[4])) {
                drop(image); drop(v); return 2;
            }
            set(image,TRACE_TIME,cell_time(strtoll(argv[4],NULL,10)));
        }
        char *end=NULL;
        uint64_t rounds=strtoull(argv[3],&end,10);
        if (!image || !rounds || *end || *argv[3]=='-' ||
            run(image,rounds,(Hooks){trace_device,alarm_event,image})<0) result=1;
        drop(image);
    } else if (!strcmp(argv[1],"events")) {
        V *image=birth(v);
        if (!events(image,argc,argv,(Hooks){output,alarm_event,NULL})) {
            fputs("Invalid event, missing device or scheduler limit\n",stderr);
            result=1;
        }
        drop(image);
    } else if (!strcmp(argv[1],"inspect")) {
        V *p=v->domain==PROGRAM ? v : at(v,PROGRAM_IMAGE);
        printf("CELL/1 domain=%" PRIu64 " cells=%zu tissues=%zu links=%zu valid=%d\n",
               v->domain,COUNT(at(p,CELLS)),COUNT(at(p,TISSUES)),COUNT(at(p,LINKS)),validate(p));
    } else if (!strcmp(argv[1],"run") || !strcmp(argv[1],"resume")) {
        V *image=!strcmp(argv[1],"run") ? birth(v) : v;
        uint64_t rounds=argc==5 ? strtoull(argv[4],NULL,10) : 10000;
        const char *fit=getenv("CELL_NETWORK_FITNESS");
        if (image && image!=v && fit && !strcmp(fit,"1")) {
            V *r=map(MAP), *chosen=network_variant(image,rounds,r);
            if (chosen) { drop(image); image=chosen; }
            V *a=at(r,3), *b=at(r,4);
            fprintf(stderr,"Network Fitness plan=%" PRIu64 " tested=%" PRIu64
                " links=%" PRIu64 "/%" PRIu64 " waits=%" PRIu64 "/%" PRIu64
                " ticks=%" PRIu64 "/%" PRIu64 "\n",number(at(r,1)),number(at(r,2)),
                number(at(a,1)),number(at(b,1)),number(at(a,2)),number(at(b,2)),number(at(a,3)),number(at(b,3)));
            drop(r);
        }
        int rc=schedule(image,rounds,(Hooks){output,alarm_event,NULL});
        if (rc<0 || (argc>=4 && !save_binary(argv[3],image))) result=1;
        if (rc==1) { fputs("Round limit reached\n",stderr); if (argc<4) result=2; }
        if (rc==2) fputs("Waiting\n",stderr);
        if (image) report_dream(image);
        if (image!=v) drop(image);
    } else result=2;
    drop(v);
    return result;
}
