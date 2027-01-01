/* Whole-network selection on a fresh, closed Machine. The scheduler used
   here is the ordinary scheduler. Driver callbacks are replaced by a log. */
typedef struct {
    V *events,*flows;
    size_t records;
    bool failed;
    uint64_t ticks,peak,bytes,cpu,links,waits;
} NetworkTrial;

static void simulated_output(const V *cell,const V *port,const V *value,void *data) {
    NetworkTrial *trial=data;
    if (++trial->records>4096 || anomalous(value)) { trial->failed=true; return; }
    V *item=map(MAP);
    set(item,1,copy(at(cell,ID))); set(item,2,copy(port)); set(item,3,copy(value));
    if (device_name(cell)) append(trial->events,item);
    else {
        V *id=at(cell,ID);
        if (!get(trial->flows,id)) put(trial->flows,copy(id),map(MAP));
        append(get(trial->flows,id),item);
    }
}
static void simulated_fault(const V *cell,const V *key,const V *value,void *data) {
    (void)cell; (void)key; (void)value;
    ((NetworkTrial *)data)->failed=true;
}
static bool closed_expression(const V *v,bool live) {
    switch (opcode(v)) {
        case ADDRESS_OF: case TIME_NOW: case AGE_OF: case KERNEL: case CELL_VALUE: return false;
        case CLONE: if (!live) return false; break;
        case REQUEST: case DELAY: case WAKE: case SOUND: case OBSERVE:
        case STATE: case NEXT_STATE: case PREV_STATE: case LEARN: return false;
    }
    for (size_t i=0;i<COUNT(v);++i) if (!closed_expression(VAL(v,i),live)) return false;
    return true;
}
static bool closed_network(const V *s) {
    V *cells=at(s,INSTANCES), *edges=at(s,ROUTES);
    if (!cells || !cells->n || cells->n>128 || COUNT(edges)>256 || number(at(s,CLOCK)) ||
        COUNT(at(s,PEERS)) || COUNT(at(s,TRACKS)) || at(s,OVERRIDES)) return false;
    for (size_t j=0;j<COUNT(edges);++j) {
        V *e=VAL(edges,j);
        if (!at(e,INPUT) || at(e,TURN) || at(e,REWIRED)) return false;
    }
    for (size_t j=0;j<cells->n;++j) {
        V *c=VAL(cells,j), *ks=at(c,KERNELS);
        const char *name=device_name(c);
        if (at(c,REMOTE_TO) || at(c,STARTED) || at(c,FITNESS_DATA) || at(c,REPLICA_OF) ||
            COUNT(at(c,EXPERIENCES)) || anomalous(ks) || !closed_expression(ks,false)) return false;
        if (name && strcmp(name,"VIDEO") && strcmp(name,"PRINTER")) return false;
        for (size_t k=0;k<COUNT(ks);++k) {
            V *code=VAL(ks,k);
            if (!code->n || opcode(VAL(code,code->n-1))!=SLEEP) return false;
        }
    }
    return true;
}
static bool first_port(V *key) {
    return key && key->domain==NUMBER && number(key)==1;
}
static bool empty_inlet_guard(V *ins) {
    if (opcode(ins)!=IF) return false;
    V *args=arguments(ins), *cond=at(args,1), *body=at(args,2);
    V *check=at(arguments(cond),1), *zero=at(arguments(cond),2);
    V *port=at(arguments(check),1);
    return opcode(body)==SLEEP && !COUNT(arguments(body)) && opcode(cond)==EQ &&
        real_number(zero)==0 && opcode(check)==AVAILABLE && opcode(port)==INPUT &&
        COUNT(arguments(port))==1 && first_port(at(arguments(port),1));
}
static V *transparent_cell(V *s,V **in,V **out) {
    V *cells=at(s,INSTANCES), *routes=at(s,ROUTES);
    for (size_t i=0;i<cells->n;++i) {
        V *c=VAL(cells,i), *ks=at(c,KERNELS);
        if (at(c,REMOTE_TO) || at(c,REPLICA_OF) || at(c,REPLICAS) || COUNT(ks)!=1 || at(c,ENDPOINT) || COUNT(at(c,DREAM)) || backlog_bytes(c)) continue;
        V *code=VAL(ks,0);
        size_t start=code->n==3 && empty_inlet_guard(VAL(code,0)) ? 1 : 0;
        if (code->n!=start+2 || opcode(VAL(code,start))!=SET ||
            opcode(VAL(code,start+1))!=SLEEP || COUNT(arguments(VAL(code,start+1)))) continue;
        V *args=arguments(VAL(code,start)), *dst=at(args,1), *src=at(args,2);
        if (opcode(dst)!=OUTPUT || opcode(src)!=INPUT || COUNT(arguments(dst))!=1 ||
            COUNT(arguments(src))!=1 || !first_port(at(arguments(dst),1)) ||
            !first_port(at(arguments(src),1))) continue;
        *in=*out=NULL;
        size_t ni=0,no=0;
        for (size_t j=0;j<routes->n;++j) {
            V *e=VAL(routes,j);
            if (number(at(e,TARGET))==number(at(c,ID))) { *in=e; ni++; }
            if (number(at(e,SOURCE))==number(at(c,ID))) { *out=e; no++; }
        }
        if (ni==1 && no==1 && *in!=*out && first_port(at(*in,INPUT)) &&
            first_port(at(*out,OUTPUT)) && number(at(*in,SOURCE))!=number(at(*out,TARGET))) return c;
    }
    return NULL;
}
static bool bypass_relay(V *s) {
    V *in,*out,*relay=transparent_cell(s,&in,&out);
    if (!relay) return false;
    V *edges=at(s,ROUTES), *routes=map(MAP);
    for (size_t i=0;i<edges->n;++i) {
        V *edge=VAL(edges,i);
        if (edge==out) continue;
        V *next=copy(edge);
        if (edge==in) {
            set(next,TARGET,copy(at(out,TARGET))); set(next,INPUT,copy(at(out,INPUT)));
            set(next,REWIRED,index_key(1));
        }
        append(routes,next);
    }
    V *saved=at(s,OVERRIDES) ? copy(at(s,OVERRIDES)) : map(MAP);
    append(saved,copy(in)); append(saved,copy(out));
    set(s,ROUTES,routes); set(s,OVERRIDES,saved);
    set(relay,STARTED,index_key(1));
    transition(VAL(at(relay,FRAME),0),ASLEEP);
    transition(relay,ASLEEP);
    return true;
}
static V *present_wait(V *ins) {
    if (opcode(ins)!=WAIT) return NULL;
    V *cond=at(arguments(ins),1), *args=arguments(cond);
    V *left=at(args,1), *right=at(args,2);
    return opcode(cond)==NE && opcode(left)==MEM && COUNT(arguments(left))==1 &&
        at(arguments(left),1)->domain==NUMBER && right && right->domain==NIL ? cond : NULL;
}
static V *reference_op(unsigned op,V *args) {
    V *v=map(REFERENCE); put(v,num(PRIMITIVE,op),args); return v;
}
static bool join_waits(V *s) {
    V *cells=at(s,INSTANCES);
    for (size_t i=0;i<cells->n;++i) {
        V *cell=VAL(cells,i), *ks=at(cell,KERNELS);
        if (at(cell,REMOTE_TO) || at(cell,REPLICA_OF)) continue;
        V *group=at(cell,REPLICAS);
        if (group) {
            if (COUNT(ks)!=1) continue;
            bool same=true;
            for (size_t g=0;g<COUNT(group);++g) {
                V *peer=get(cells,VAL(group,g));
                if (!peer || !equal(at(peer,KERNELS),ks,true)) same=false;
            }
            if (!same) continue;
        }
        for (size_t j=0;j<COUNT(ks);++j) {
            V *code=VAL(ks,j);
            for (size_t pc=1;pc<code->n;++pc) {
                V *left=present_wait(VAL(code,pc-1)), *right=present_wait(VAL(code,pc));
                if (!left || !right) continue;
                V *next=map(CODE), *both=map(MAP), *args=map(MAP);
                append(both,copy(left)); append(both,copy(right));
                append(args,reference_op(AND_OP,both));
                for (size_t k=0;k<code->n;++k) {
                    if (k==pc-1) append(next,reference_op(WAIT,args));
                    else if (k!=pc) append(next,copy(VAL(code,k)));
                }
                if (!valid_kernel(next,cell)) { drop(next); return false; }
                V *mutation=map(OBJECT);
                set(mutation,ID,copy(at(cell,ID))); set(mutation,AGE,copy(at(cell,AGE)));
                set(mutation,KERNELS,copy(ks)); append(at(cell,ANCESTRY),mutation);
                put(ks,copy(KEY(ks,j)),next);
                set(s,FITNESS_PC,index_key(pc));
                for (size_t g=0;g<COUNT(group);++g) {
                    V *peer=get(cells,VAL(group,g));
                    if (peer==cell) continue;
                    V *ancestor=copy(mutation);
                    set(ancestor,ID,copy(at(peer,ID))); set(ancestor,AGE,copy(at(peer,AGE)));
                    append(at(peer,ANCESTRY),ancestor);
                    set(peer,KERNELS,copy(ks));
                }
                return true;
            }
        }
    }
    return false;
}

/* A device event is the replay boundary. Keep an unexecuted image and a
   bounded transcript, never a socket, callback or transport sequence. */
static bool live_allowed(const V *s,bool injected) {
    V *cells=at(s,INSTANCES), *edges=at(s,ROUTES);
    if (!COUNT(cells) || cells->n>128 || COUNT(edges)>256 || COUNT(at(s,TRACKS))) return false;
    bool source=false;
    for (size_t j=0;j<COUNT(edges);++j) {
        V *e=VAL(edges,j);
        if (!at(e,INPUT) || at(e,TURN)) return false;
    }
    for (size_t j=0;j<cells->n;++j) {
        V *c=VAL(cells,j), *ks=at(c,KERNELS), *fs=at(c,FRAME);
        const char *name=device_name(c);
        bool driver=name && (!strcmp(name,"NATURAL") || !strcmp(name,"KEYBOARD") || !strcmp(name,"MOUSE"));
        if (name && !driver && strcmp(name,"VIDEO") && strcmp(name,"PRINTER")) return false;
        if (at(c,FITNESS_DATA) || COUNT(at(c,REQUESTS)) || anomalous(ks) ||
            !closed_expression(ks,true)) return false;
        if (backlog_bytes(c)) {
            if (!injected || !driver || !pending(c)) return false;
            source=true;
        }
        if (at(c,REMOTE_TO)) continue;
        for (size_t k=0;k<COUNT(ks);++k) {
            V *code=VAL(ks,k), *f=get(fs,KEY(ks,k));
            if (!COUNT(code) || opcode(VAL(code,code->n-1))!=SLEEP ||
                number(at(f,STATUS))==WAITING || number(at(f,CURSOR)) || number(at(f,READY))) return false;
        }
    }
    return source==injected;
}
/* One in-flight ballot per CEL/3 replica session. A provisional genome
   never replaces Dream, execution frames or ports. */
bool network_image_valid(const V *s) { return valid_image(s); }
bool network_vote(V *s,unsigned action,uint64_t tx,uint64_t pc) {
    if (!s || !tx) return false;
    V *pending_vote=at(s,FITNESS_TX), *c=at(at(s,INSTANCES),1);
    V *done=at(s,FITNESS_DONE);
    if (done && tx<=number(at(done,1)))
        return tx==number(at(done,1)) && action==number(at(done,2)) && pc==number(at(done,3));
    if (pending_vote && number(at(pending_vote,1))!=tx) return false;
    if (action==5) {
        if (pending_vote) return number(at(pending_vote,2))==pc;
        if (!pc || !c || COUNT(at(s,INSTANCES))!=1 || COUNT(at(c,KERNELS))!=1 ||
            !live_allowed(s,false)) return false;
        V *trial=copy(s);
        if (!join_waits(trial) || number(at(trial,FITNESS_PC))!=pc) { drop(trial); return false; }
        V *next=at(at(trial,INSTANCES),1), *vote=map(MAP);
        set(vote,1,index_key(tx)); set(vote,2,index_key(pc));
        set(vote,3,copy(at(next,KERNELS))); set(vote,4,copy(at(next,ANCESTRY)));
        set(s,FITNESS_TX,vote);
        drop(trial);
        return true;
    }
    if (action==6) {
        if (!pending_vote || number(at(pending_vote,2))!=pc || !c) return false;
        set(c,KERNELS,copy(at(pending_vote,3)));
        set(c,ANCESTRY,copy(at(pending_vote,4)));
    } else if (action!=7) return false;
    V *receipt=map(MAP);
    append(receipt,index_key(tx)); append(receipt,index_key(action)); append(receipt,index_key(pc));
    set(s,FITNESS_DONE,receipt);
    V *key=index_key(FITNESS_TX); erase(s,key); drop(key);
    return true;
}

bool network_enabled(void) {
    const char *value=getenv("CELL_NETWORK_FITNESS");
    return value && !strcmp(value,"1");
}
V *network_begin(V *s) {
    if (!s) return NULL;
    if (!live_allowed(s,true)) {
        if (at(s,LIVE_FITNESS)) set(at(s,LIVE_FITNESS),1,index_key(0));
        return NULL;
    }
    V *in,*out,*cells=at(s,INSTANCES);
    bool eligible=transparent_cell(s,&in,&out)!=NULL;
    for (size_t j=0;!eligible && j<cells->n;++j) {
        V *cell=VAL(cells,j), *ks=at(cell,KERNELS);
        if (at(cell,REMOTE_TO) || at(cell,REPLICA_OF)) continue;
        for (size_t k=0;k<COUNT(ks);++k) {
            V *code=VAL(ks,k);
            for (size_t pc=1;pc<code->n;++pc)
                if (present_wait(VAL(code,pc-1)) && present_wait(VAL(code,pc))) eligible=true;
        }
    }
    if (!eligible) return NULL;
    V *sample=map(MAP);
    set(sample,1,copy(s)); set(sample,2,map(MAP)); set(sample,4,map(MAP));
    return sample;
}
void network_receipt(V *sample,const V *cell,const V *key,const V *input,const V *answer) {
    if (!sample || at(sample,3)) return;
    V *log=at(sample,2), *id=at(cell,ID);
    if (log->n>=128 || number(at(answer,1))>1) { set(sample,3,index_key(1)); return; }
    V *record=NULL;
    if (key) {
        record=map(MAP); append(log,record);
        set(record,1,copy(id)); set(record,2,copy(key)); set(record,3,copy(input));
        set(record,4,map(MAP)); set(record,5,copy(at(cell,REMOTE_TO)));
    } else {
        for (size_t i=log->n;i>0;--i) if (equal(at(VAL(log,i-1),1),id,true)) {
            record=VAL(log,i-1); break;
        }
    }
    if (!record) { set(sample,3,index_key(1)); return; }
    for (size_t i=1;i<COUNT(answer);++i) {
        if (COUNT(at(record,4))>=256) { set(sample,3,index_key(1)); return; }
        append(at(record,4),copy(VAL(answer,i)));
    }
    set(record,6,copy(at(answer,1)));
}
typedef struct { V *sample; Hooks hooks; } ObservedRun;
static void live_output(const V *cell,const V *port,const V *value,void *context) {
    ObservedRun *r=context;
    if (device_name(cell)) {
        V *events=at(r->sample,4);
        if (COUNT(events)>=4096) set(r->sample,3,index_key(1));
        else {
            V *entry=map(MAP);
            set(entry,1,copy(at(cell,ID))); set(entry,2,copy(port)); set(entry,3,copy(value));
            append(events,entry);
        }
    }
    if (r->hooks.output) r->hooks.output(cell,port,value,r->hooks.ctx);
}
static void live_alarm(const V *cell,const V *key,const V *item,void *context) {
    ObservedRun *r=context;
    set(r->sample,3,index_key(1));
    if (r->hooks.alarm) r->hooks.alarm(cell,key,item,r->hooks.ctx);
}
int network_run(V *image,uint64_t budget,Hooks hooks,V *sample) {
    if (!sample) return run(image,budget,hooks);
    ObservedRun r={sample,hooks};
    return run(image,budget,(Hooks){live_output,live_alarm,&r});
}
static bool replay_receipts(V *s,const V *log,size_t *position,int *rc) {
    V *cells=at(s,INSTANCES);
    for (size_t i=0;i<COUNT(cells);++i) {
        V *c=VAL(cells,i), *ports=at(c,INPUTS);
        if (!at(c,REMOTE_TO)) continue;
        for (size_t j=0;j<COUNT(ports);++j) {
            V *q=VAL(ports,j);
            if (!COUNT(q)) continue;
            if (*position>=COUNT(log)) return false;
            V *r=VAL(log,(*position)++), *events=at(r,4);
            if (number(at(r,6)) || !equal(at(r,1),at(c,ID),true) ||
                !equal(at(r,5),at(c,REMOTE_TO),true) || !equal(at(r,2),KEY(ports,j),true) ||
                !equal(at(r,3),VAL(q,0),true)) return false;
            drop(shift(q));
            for (size_t k=0;k<COUNT(events);++k) {
                V *event=VAL(events,k);
                if (!remote_output(c,at(event,1),at(event,2))) return false;
            }
            *rc=1;
            break;
        }
    }
    return true;
}

static bool simulate_network(V *s,uint64_t budget,NetworkTrial *t,const V *log) {
    size_t position=0;
    t->events=map(MAP);
    t->flows=map(MAP);
    t->links=COUNT(at(s,ROUTES));
    t->bytes=packed_bytes(at(s,ROUTES));
    V *cells=at(s,INSTANCES);
    for (size_t j=0;j<cells->n;++j) {
        V *ks=at(VAL(cells,j),KERNELS);
        t->bytes+=packed_bytes(ks);
        for (size_t k=0;k<COUNT(ks);++k)
            for (size_t pc=0;pc<COUNT(VAL(ks,k));++pc)
                if (opcode(VAL(VAL(ks,k),pc))==WAIT) ++t->waits;
    }
    uint64_t start=fitness_cpu_us();
    int rc=1;
    while (rc==1 && t->ticks<budget && !t->failed) {
        uint64_t pending=0;
        for (size_t j=0;j<cells->n;++j) pending+=backlog_bytes(VAL(cells,j));
        if (pending>t->peak) t->peak=pending;
        rc=run_policy(s,1,(Hooks){simulated_output,simulated_fault,t},NULL);
        if (rc<0 || (log && !replay_receipts(s,log,&position,&rc))) return false;
        ++t->ticks;
    }
    t->cpu=fitness_cpu_us()-start;
    if (position!=COUNT(log) || rc || t->failed || !t->events->n) return false;
    for (size_t j=0;j<cells->n;++j) {
        V *c=VAL(cells,j), *frames=at(c,FRAME);
        if (backlog_bytes(c)) return false;
        for (size_t k=0;k<COUNT(frames);++k)
            if (number(at(VAL(frames,k),STATUS))==WAITING) return false;
    }
    return true;
}
static bool same_network_result(V *a,V *b,V *flows,V *other_flows,const V *skip) {
    V *cells=at(a,INSTANCES);
    const unsigned fields[]={DREAM,SIGNALS,LAST,INPUTS,OUTPUTS};
    if (COUNT(at(b,INSTANCES))!=cells->n) return false;
    for (size_t j=0;j<cells->n;++j) {
        V *c=VAL(cells,j), *other=get(at(b,INSTANCES),KEY(cells,j));
        if (!other) return false;
        if ((!skip || !equal(at(c,ID),skip,false)) &&
            !equal(get(flows,at(c,ID)),get(other_flows,at(c,ID)),true)) return false;
        for (unsigned k=0;k<sizeof fields/sizeof *fields;++k) {
            if (skip && equal(at(c,ID),skip,false) && (fields[k]==LAST || fields[k]==SIGNALS)) continue;
            if (!equal(at(c,fields[k]),at(other,fields[k]),true)) return false;
        }
    }
    return true;
}
/* Replay only private images with the same recorded receipts. */
static bool measure_network(const V *image,V *result,uint64_t budget,NetworkTrial *cost,const V *log) {
    if (!simulate_network(result,budget,cost,log)) return false;
    if (cost->cpu>CPU_MARGIN_US) {
        uint64_t cpu[2];
        for (int i=0;i<2;++i) {
            V *state=copy(image);
            NetworkTrial t={0};
            bool ok=simulate_network(state,budget,&t,log) &&
                t.ticks==cost->ticks && t.peak==cost->peak && t.bytes==cost->bytes &&
                t.links==cost->links && t.waits==cost->waits && equal(cost->events,t.events,true) &&
                same_network_result(result,state,cost->flows,t.flows,NULL);
            cpu[i]=t.cpu;
            drop(t.events); drop(t.flows); drop(state);
            if (!ok) return false;
        }
        cost->cpu=median_cpu(cost->cpu,cpu[0],cpu[1]);
    }
    return true;
}
static bool network_improves(NetworkTrial a,NetworkTrial b) {
    return a.links<=b.links && a.waits<=b.waits && a.ticks<=b.ticks &&
        a.peak<=b.peak && a.bytes<=b.bytes && a.cpu<=b.cpu+b.cpu/4+CPU_MARGIN_US &&
        (a.links<b.links || a.waits<b.waits);
}
static V *network_metrics(NetworkTrial t) {
    V *m=map(MAP);
    set(m,1,index_key(t.links)); set(m,2,index_key(t.waits)); set(m,3,index_key(t.ticks));
    set(m,4,index_key(t.peak)); set(m,5,index_key(t.bytes)); set(m,6,index_key(t.cpu));
    return m;
}
/* Returns an owned, unexecuted image, or NULL to keep the original. */
static V *select_network(const V *image,uint64_t budget,V *report,const V *sample,V *actual) {
    V *log=at(sample,2);
    if (!image || !budget || budget>10000 || !valid_image(image) || (!log && !closed_network(image))) return NULL;
    V *original=copy(image), *selected=NULL;
    NetworkTrial base={0};
    if (!measure_network(image,original,budget,&base,log) ||
        (sample && !equal(base.events,at(sample,4),true)) ||
        (actual && !same_network_result(original,actual,base.flows,base.flows,NULL))) {
        drop(base.events); drop(base.flows); drop(original); return NULL;
    }
    NetworkTrial best=base;
    unsigned plan=0,tested=0;
    for (unsigned mask=1;mask<=3;++mask) {
        V *candidate=copy(image), *in=NULL,*out=NULL;
        V *relay=(mask&1) ? transparent_cell(candidate,&in,&out) : NULL;
        if (((mask&1) && !bypass_relay(candidate)) || ((mask&2) && !join_waits(candidate))) {
            drop(candidate); continue;
        }
        ++tested;
        V *trial=copy(candidate);
        NetworkTrial metrics={0};
        if (measure_network(candidate,trial,budget,&metrics,log) && equal(base.events,metrics.events,true) &&
            same_network_result(original,trial,base.flows,metrics.flows,at(relay,ID)) &&
            network_improves(metrics,base) && network_improves(metrics,best)) {
            drop(selected); selected=candidate; candidate=NULL;
            best=metrics; plan=mask;
        }
        drop(metrics.events); drop(metrics.flows); drop(trial); drop(candidate);
    }
    if (report) {
        set(report,1,index_key(plan)); set(report,2,index_key(tested));
        set(report,3,network_metrics(base)); set(report,4,network_metrics(best));
    }
    drop(base.events); drop(base.flows); drop(original);
    return selected;
}

V *network_variant(const V *image,uint64_t budget,V *report) {
    return select_network(image,budget,report,NULL,NULL);
}

/* The host calls this synchronously after the last ACK and before the next
   injection. Never install a replayed state. Patch only the winning edges
   and idle Kernel definitions in the original Machine. */
unsigned network_finish(V *s,V *sample) {
    int result=network_coordinate(s,sample,NULL,NULL);
    return result>0 ? (unsigned)result : 0;
}
int network_coordinate(V *s,V *sample,NetworkBallot ballot,void *context) {
    int vote=1;
    if (!sample) return 0;
    V *image=at(sample,1), *log=at(sample,2), *report=map(MAP);
    V *prior=at(s,LIVE_FITNESS);
    bool safe=!at(sample,3) && live_allowed(s,false) &&
        equal(at(s,ROUTES),at(image,ROUTES),true) &&
        COUNT(at(s,INSTANCES))==COUNT(at(image,INSTANCES));
    V *candidate=safe ? select_network(image,10000,report,sample,s) : NULL;
    unsigned plan=candidate ? (unsigned)number(at(report,1)) : 0;
    bool commit=plan && number(at(prior,1))==plan && !number(at(prior,5)) &&
                equal(at(prior,7),at(s,ROUTES),true);
    if (commit && !COUNT(log) && !number(at(prior,6))) {
        V *cells=at(s,INSTANCES);
        for (size_t j=0;j<cells->n;++j) if (at(VAL(cells,j),REMOTE_TO)) commit=false;
    }
    if (commit) {
        V *relayIn,*relayOut;
        V *relay=(plan&1) ? transparent_cell(s,&relayIn,&relayOut) : NULL;
        if ((plan&1) && !relay) commit=false;
        if (commit && (plan&2)) {
            V *members=at(s,INSTANCES);
            bool coordinated=false;
            for (size_t j=0;j<members->n;++j) {
                V *member=VAL(members,j), *next=get(at(candidate,INSTANCES),KEY(members,j));
                if (at(member,REMOTE_TO) && !equal(at(member,KERNELS),at(next,KERNELS),true))
                    coordinated=true;
            }
            if (coordinated) {
                /* Build the post-decision checkpoint from the live state.
                   Only the approved definitions and edges cross from the trial. */
                V *cut=copy(s);
                for (size_t j=0;j<members->n;++j) {
                    V *dst=VAL(at(cut,INSTANCES),j), *next=get(at(candidate,INSTANCES),KEY(members,j));
                    if (!equal(at(dst,KERNELS),at(next,KERNELS),true)) {
                        set(dst,KERNELS,copy(at(next,KERNELS)));
                        set(dst,ANCESTRY,copy(at(next,ANCESTRY)));
                    }
                }
                if (plan&1) bypass_relay(cut);
                set(cut,FITNESS_PC,copy(at(candidate,FITNESS_PC)));
                V *stats=copy(report);
                set(stats,5,index_key(plan)); set(stats,9,index_key(plan));
                set(stats,8,index_key(number(at(prior,8))+COUNT(log)));
                set(stats,10,index_key(number(at(prior,10))+1));
                set(cut,LIVE_FITNESS,stats);
                vote=ballot ? ballot(s,cut,context) : 0;
                drop(cut);
                commit=vote>0;
            }
        }
        if (commit && (plan&2)) {
            V *cells=at(s,INSTANCES);
            for (size_t j=0;j<cells->n;++j) {
                V *cell=VAL(cells,j), *winner=get(at(candidate,INSTANCES),KEY(cells,j));
                if (!equal(at(cell,KERNELS),at(winner,KERNELS),true)) {
                    set(cell,KERNELS,copy(at(winner,KERNELS)));
                    set(cell,ANCESTRY,copy(at(winner,ANCESTRY)));
                }
            }
        }
        if (commit && (plan&1)) bypass_relay(s);
    }
    set(report,5,index_key(commit ? plan : 0));
    set(report,6,index_key(COUNT(log)));
    if (plan && !commit) set(report,7,copy(at(s,ROUTES)));
    set(report,8,index_key(number(at(prior,8))+COUNT(log)));
    set(report,9,index_key(commit ? plan : number(at(prior,9))));
    set(report,10,index_key(number(at(prior,10))+1));
    set(s,LIVE_FITNESS,report);
    drop(candidate); drop(sample);
    return vote<0 ? -1 : commit ? (int)plan : 0;
}
