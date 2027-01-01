/* A trial executes only the register subset against private copies.
   Measure the compact working set, not allocator capacity or the host heap. */
uint64_t fitness_cpu_us(void);
#define CPU_MARGIN_US 32000u

static uint64_t median_cpu(uint64_t a,uint64_t b,uint64_t c) {
    if (a>b) { uint64_t tmp=a; a=b; b=tmp; }
    return c<a ? a : c>b ? b : c;
}
typedef struct {
    uint64_t steps, cpu, memory, fifo, tested;
} Trial;

static size_t packed_bytes(const V *v) {
    Buffer b={0};
    bool ok=encode(v,false,&b);
    free(b.data);
    return ok ? b.len : 0;
}
static uint64_t backlog_bytes(const V *cell) {
    uint64_t bytes=0;
    for (int i=0;i<2;++i) {
        V *ports=at(cell,i ? OUTPUTS : INPUTS);
        for (size_t j=0;j<COUNT(ports);++j) {
            V *q=VAL(ports,j);
            for (size_t k=0;k<COUNT(q);++k) bytes+=packed_bytes(VAL(q,k));
        }
    }
    return bytes;
}
static bool replay_sample(const V *code,const V *input,const V *expected,Trial *cost,
                          uint64_t bytes,uint64_t waiting) {
    V *f=frame(), *sandbox=map(STATE_IMAGE), *cell=map(OBJECT), *k=index_key(1);
    V *local=copy(code), *regs=at(f,REG);
    Context ctx={sandbox,cell,f,k,local,{0},NULL};
    put(regs,copy(at(arguments(VAL(local,1)),2)),copy(input));
    size_t pc=2;
    uint64_t start=cost->steps;
    bool ok=true;
    for (;;) {
        uint64_t memory=bytes;
        for (size_t j=0;j<regs->n;++j) {
            V *value=VAL(regs,j);
            size_t n=packed_bytes(value);
            if (!n || anomalous(value)) { ok=false; break; }
            memory+=n;
        }
        if (memory>cost->memory) cost->memory=memory;
        if (!ok || pc+1>=local->n || cost->steps>=100000) break;
        ++cost->steps;
        set(f,CURSOR,index_key(pc+1));
        execute(&ctx,VAL(local,pc));
        pc=number(at(f,CURSOR));
    }
    V *out=at(arguments(VAL(local,local->n-1)),2);
    V *value=get(regs,at(arguments(out),1));
    ok=ok && value && pc==local->n-1 && !anomalous(local) && equal(value,expected,true);
    cost->fifo+=(cost->steps-start+1)*waiting;
    drop(local); drop(k); drop(f); drop(cell); drop(sandbox);
    return ok;
}
static bool evaluate_once(V *parent,V *code,uint64_t waiting,Trial *cost) {
    if (!valid_kernel(code,parent) || !pure_code(code) || anomalous(code)) return false;
    V *rows=at(parent,DREAM);
    uint64_t bytes=packed_bytes(code);
    if (!bytes) return false;
    for (size_t i=0;i<COUNT(rows);i++) {
        V *key=KEY(rows,i), *answer=VAL(rows,i);
        if (answer->domain && !get(at(parent,WEIGHTS),key)) waiting+=packed_bytes(key);
    }
    uint64_t start=fitness_cpu_us();
    for (size_t i=0;i<COUNT(rows);i++) {
        V *key=KEY(rows,i), *answer=VAL(rows,i);
        if (!answer->domain || get(at(parent,WEIGHTS),key)) continue;
        ++cost->tested;
        if (!centre(real_number(key)) || anomalous(answer) ||
            !replay_sample(code,key,answer,cost,bytes,waiting)) return false;
        waiting-=packed_bytes(key);
    }
    cost->cpu=fitness_cpu_us()-start;
    return cost->tested>0;
}
static bool same_cost(Trial a,Trial b) {
    return a.steps==b.steps && a.memory==b.memory && a.fifo==b.fifo && a.tested==b.tested;
}

static bool evaluate_variant(V *parent,V *code,uint64_t waiting,Trial *cost) {
    if (!evaluate_once(parent,code,waiting,cost)) return false;
    if (cost->cpu>CPU_MARGIN_US) {
        Trial extra[2]={0};
        for (int i=0;i<2;++i)
            if (!evaluate_once(parent,code,waiting,&extra[i]) || !same_cost(*cost,extra[i])) return false;
        cost->cpu=median_cpu(cost->cpu,extra[0].cpu,extra[1].cpu);
    }
    return true;
}
/* Compact straight-line register writes. A read or control-flow boundary
   ends the search. Keep every operation capable of generating anomalies. */
static V *compact_variant(const V *code) {
    V *candidate=map(CODE);
    for (size_t i=0;i<code->n;++i) {
        V *ins=VAL(code,i), *args=arguments(ins), *key=at(args,1);
        unsigned op=opcode(ins);
        bool dead=false;
        if (op==ASSIGN_REG && centre(real_number(at(args,2)))) {
            for (size_t j=i+1;j<code->n;++j) {
                V *next=VAL(code,j), *a=arguments(next);
                unsigned kind=opcode(next);
                if (kind!=ADD_REGISTER && !(kind==ASSIGN_REG && centre(real_number(at(a,2))))) break;
                if (equal(key,at(a,1),false)) { dead=true; break; }
            }
        }
        if (!dead) append(candidate,copy(ins));
    }
    if (candidate->n<code->n) return candidate;
    drop(candidate); return NULL;
}
static V *known_number(V *known,V *operand) {
    return register_arg(operand) ? get(known,at(arguments(operand),1)) :
        centre(real_number(operand)) ? operand : NULL;
}
/* Concurrent Kernels have no single input/output oracle. A candidate must
   preserve every observable instruction, including its position and lane.
   Replay only closed, register-local intervals. Erase knowledge at each
   effect, branch or unknown operand: no live object enters the sandbox. */
static bool local_step(V *ins,V *regs) {
    unsigned op=opcode(ins);
    V *args=arguments(ins), *a=at(args,1), *b=at(args,2), *d=at(args,3);
    if (!a) return false;
    if (op==ADD_REGISTER) return a->domain==NUMBER;
    if (op==ASSIGN_REG) return a->domain==NUMBER && centre(real_number(b));
    if (op==MULTIPLY_REG) return get(regs,a) && get(regs,b);
    if ((op!=ADD && op!=SUB && op!=MUL) || !register_arg(a)) return false;
    return get(regs,at(arguments(a),1)) && known_number(regs,b) &&
           (!d || known_number(regs,d));
}

/* Fold constant operations only when both inputs are untyped, exact integers.
   Bound the folded value to the same exact range on both runtimes. */
static V *fold_variant(const V *code) {
    V *candidate=copy(code), *known=map(MAP);
    bool changed=false;
    for (size_t i=0;i<code->n;++i) {
        V *ins=VAL(code,i), *args=arguments(ins), *key=at(args,1), *v=at(args,2);
        unsigned op=opcode(ins);
        if (!local_step(ins,known)) { drop(known); known=map(MAP); continue; }
        if (op==ASSIGN_REG && centre(real_number(v))) put(known,copy(key),copy(v));
        else if (op==ADD_REGISTER) put(known,copy(key),index_key(0));
        else if (op==MULTIPLY_REG || op==ADD || op==SUB || op==MUL) {
            V *left=NULL, *right=NULL;
            if (op==MULTIPLY_REG) {
                left=get(known,key); right=get(known,v);
            } else {
                V *third=at(args,3);
                left=known_number(known,third ? v : key);
                right=known_number(known,third ? third : v);
                key=at(arguments(key),1);
            }
            if (!left || !right || !get(known,key)) { erase(known,key); continue; }
            V *product=numeric_op(op==MULTIPLY_REG ? MUL : op,left,right,0);
            if (centre(real_number(product))) {
                V *replacement=copy(ins);
                drop(KEY(replacement,0)); KEY(replacement,0)=num(PRIMITIVE,ASSIGN_REG);
                set(arguments(replacement),1,copy(key));
                set(arguments(replacement),2,copy(product));
                if (at(arguments(replacement),3)) erase(arguments(replacement),KEY(arguments(replacement),2));
                drop(VAL(candidate,i)); VAL(candidate,i)=replacement;
                put(known,copy(key),product);
                changed=true;
            } else { drop(product); erase(known,key); }
        } else { drop(known); known=map(MAP); }
    }
    drop(known);
    if (changed) return candidate;
    drop(candidate); return NULL;
}
/* A final product with a dead loop index can omit the neutral factor 1.
   Exclude aliasing, mutable bounds and externally observable instructions. */
static V *product_variant(const V *code) {
    if (!pure_code(code) || code->n<6 || anomalous(code)) return NULL;
    size_t i=code->n-4;
    for (size_t j=2;j<i;j++) {
        uint64_t op=opcode(VAL(code,j));
        if (op!=ADD_REGISTER && op!=ASSIGN_REG && op!=MULTIPLY_REG) return NULL;
    }
    V *loop=VAL(code,i), *body=VAL(code,i+1), *end=VAL(code,i+2);
    V *args=arguments(loop), *index=at(args,1), *limit=at(args,3);
    V *mul=arguments(body), *acc=at(mul,1), *result=at(arguments(VAL(code,i+3)),2);
    if (opcode(loop)!=FOR_REG || real_number(at(args,2))!=1 || !limit ||
        opcode(body)!=MULTIPLY_REG || opcode(end)!=NEXT_REG ||
        !equal(index,at(mul,2),false) || !equal(index,at(arguments(end),1),false) ||
        equal(index,acc,false) || !equal(acc,at(arguments(result),1),false)) return NULL;
    if (register_arg(limit)) {
        V *bound=at(arguments(limit),1);
        if (equal(bound,acc,false) || equal(bound,index,false)) return NULL;
    } else if (!centre(real_number(limit))) return NULL;
    V *candidate=copy(code);
    set(arguments(VAL(candidate,i)),2,index_key(2));
    return candidate;
}
/* Prefer a Pareto improvement. Short CPU intervals are noisy, so use
   steps as the stable signal and veto substantial measured regressions. */
static bool improves(Trial a,Trial b) {
    return a.steps<=b.steps && a.memory<=b.memory && a.fifo<=b.fifo &&
        a.cpu<=b.cpu+b.cpu/4+CPU_MARGIN_US &&
        (a.steps<b.steps || a.memory<b.memory || a.fifo<b.fifo);
}
static bool replay_lane(V *code,V *key,V *journal,Trial *cost,bool verify,uint64_t *barriers) {
    V *f=frame(), *sandbox=map(STATE_IMAGE), *cell=map(OBJECT), *local=copy(code);
    Context ctx={sandbox,cell,f,key,local,{0},NULL};
    bool ok=true;
    size_t live=0,peak=0;
    for (size_t i=0;ok && i<code->n;++i) {
        V *ins=VAL(local,i), *regs=at(f,REG);
        ++cost->steps;
        if (!local_step(ins,regs)) {
            ++*barriers;
            if (verify) ok=equal(VAL(journal,i),ins,true);
            else append(journal,copy(ins));
            live=0;
            set(f,REG,map(MAP));
            continue;
        }
        set(f,CURSOR,index_key(i+1));
        V *target=at(arguments(ins),1);
        if (register_arg(target)) target=at(arguments(target),1);
        if (get(regs,target)) live-=packed_bytes(get(regs,target));
        execute(&ctx,ins);
        if (anomalous(local) || anomalous(regs)) { ok=false; break; }
        /* Only the destination can change. Matching it at each step implies
           the complete visible register prefix matches at every barrier. */
        V *value=get(regs,target);
        if (!value || !centre(real_number(value))) { ok=false; break; }
        live+=packed_bytes(value);
        if (live>peak) peak=live;
        V *delta=map(MAP);
        put(delta,copy(target),copy(value));
        if (verify) {
            ok=equal(VAL(journal,i),delta,true);
            drop(delta);
        } else append(journal,delta);
        ++cost->tested;
    }
    cost->memory+=peak;
    drop(local); drop(cell); drop(sandbox); drop(f);
    return ok;
}

static bool replay_once(V *ks,V *journals,Trial *cost,bool verify,uint64_t waiting,uint64_t *barriers) {
    for (size_t j=0;j<ks->n;++j) {
        size_t bytes=packed_bytes(VAL(ks,j));
        if (!bytes) return false;
        cost->memory+=bytes;
    }
    uint64_t start=fitness_cpu_us();
    for (size_t j=0;j<ks->n;++j) {
        V *key=KEY(ks,j), *code=VAL(ks,j);
        if (!verify) put(journals,copy(key),map(MAP));
        V *journal=get(journals,key);
        if (!journal || (verify && journal->n!=code->n) ||
            !replay_lane(code,key,journal,cost,verify,barriers)) return false;
    }
    cost->cpu=fitness_cpu_us()-start;
    cost->fifo=waiting*cost->steps;
    return cost->tested>0;
}

static bool replay_network(V *ks,V *journals,Trial *cost,bool verify,uint64_t waiting,uint64_t *barriers) {
    if (!replay_once(ks,journals,cost,verify,waiting,barriers)) return false;
    if (cost->cpu>CPU_MARGIN_US) {
        Trial extra[2]={0};
        for (int i=0;i<2;++i) {
            uint64_t seen=0;
            V *log=verify ? journals : map(MAP);
            bool ok=replay_once(ks,log,&extra[i],verify,waiting,&seen) &&
                seen==*barriers && same_cost(*cost,extra[i]) && (verify || equal(log,journals,true));
            if (!verify) drop(log);
            if (!ok) return false;
        }
        cost->cpu=median_cpu(cost->cpu,extra[0].cpu,extra[1].cpu);
    }
    return true;
}

static void record_trial(V *parent,V *child,Trial before,Trial best,bool accepted,
                         size_t variants,uint64_t waiting,uint64_t lanes,uint64_t barriers) {
    V *report=map(MAP);
    set(report,1,index_key(before.tested)); set(report,2,index_key(before.steps));
    set(report,3,index_key(best.steps)); set(report,4,index_key(accepted));
    set(report,5,index_key(before.cpu)); set(report,6,index_key(best.cpu));
    set(report,7,index_key(before.memory)); set(report,8,index_key(best.memory));
    set(report,9,index_key(before.fifo)); set(report,10,index_key(best.fifo));
    set(report,11,index_key(variants)); set(report,12,index_key(waiting));
    set(report,13,index_key(lanes)); set(report,14,index_key(barriers));
    set(parent,EVOLUTION,report);
    if (child) set(child,EVOLUTION,copy(report));
}

static void inherit_variant(V *parent,V *child,V *ks) {
    V *mutation=map(OBJECT);
    set(mutation,ID,copy(at(parent,ID))); set(mutation,AGE,copy(at(parent,AGE)));
    set(mutation,KERNELS,copy(at(parent,KERNELS)));
    append(at(child,ANCESTRY),mutation);
    set(child,KERNELS,ks);
}

/* When code travels as data, changing a local instruction can change a
   transmitted packet even if the send itself stays identical. */
static bool code_visible(const V *v) {
    unsigned op=opcode(v);
    if (op==CELL_VALUE || op==KERNEL) return true;
    if (op==STATE || op==NEXT_STATE || op==PREV_STATE || op==SLEEP || op==WAKE) return false;
    for (size_t i=0;i<COUNT(v);++i) if (code_visible(VAL(v,i))) return true;
    return false;
}
static void evolve_concurrent(V *s,V *parent,V *child) {
    V *ks=at(parent,KERNELS);
    if (!COUNT(ks) || anomalous(ks) || code_visible(ks)) return;
    V *candidate=copy(ks);
    size_t changes=0,steps=0;
    for (size_t j=0;j<ks->n;++j) {
        V *code=VAL(ks,j);
        steps+=code->n;
        if (steps>1024) { drop(candidate); return; }
        V *next=fold_variant(code);
        if (!next) continue;
        if (!valid_kernel(next,parent)) { drop(next); drop(candidate); return; }
        put(candidate,copy(KEY(ks,j)),next);
        ++changes;
    }
    if (!changes) { drop(candidate); return; }
    if (child) increment(parent,FITNESS_RUNS);
    Trial before={0},after={0};
    uint64_t waiting=backlog_bytes(parent), barriers=0, seen=0;
    V *journals=map(MAP);
    bool ok=replay_network(ks,journals,&before,false,waiting,&barriers) &&
        replay_network(candidate,journals,&after,true,waiting,&seen) &&
        seen==barriers && before.tested==after.tested && improves(after,before);
    drop(journals);
    if (ok && !child) child=clone_local(s,parent);
    ok=ok && child;
    record_trial(parent,child,before,ok ? after : before,ok,1,waiting,ks->n,barriers);
    if (ok) inherit_variant(parent,child,candidate);
    else drop(candidate);
}

static void evolve(V *parent,V *child) {
    if (!child || at(at(parent,DISABLED),FITNESS) ||
        !at(at(parent,FITNESS_DATA),3) || COUNT(at(at(parent,FITNESS_DATA),3))) return;
    V *ks=at(parent,KERNELS);
    if (!COUNT(ks)) return;
    V *code=VAL(ks,0);
    if (ks->n!=1 || !pure_code(code)) { evolve_concurrent(NULL,parent,child); return; }
    if (anomalous(code) || code->n>1024) return;
    V *variants[7]={0};
    size_t n=0;
    for (unsigned pass=0;pass<3;++pass) {
        size_t prior=n;
        for (size_t j=0;j<=prior;++j) {
            V *base=j ? variants[j-1] : code;
            V *next=pass==0 ? fold_variant(base) : pass==1 ? compact_variant(base) : product_variant(base);
            if (next) variants[n++]=next;
        }
    }
    if (!n) return;
    increment(parent,FITNESS_RUNS);
    uint64_t waiting=backlog_bytes(parent);
    Trial before={0},best={0};
    bool valid=evaluate_variant(parent,code,waiting,&before);
    best=before;
    V *winner=NULL;
    for (size_t i=0;valid && i<n;++i) {
        Trial t={0};
        if (evaluate_variant(parent,variants[i],waiting,&t) && improves(t,before) && improves(t,best)) {
            winner=variants[i]; best=t;
        }
    }
    record_trial(parent,child,before,best,winner!=NULL,n,waiting,0,0);
    for (size_t i=0;i<n;++i) if (variants[i]!=winner) drop(variants[i]);
    if (!winner) return;
    V *selected=map(MAP);
    put(selected,copy(KEY(ks,0)),winner);
    inherit_variant(parent,child,selected);
}
static const V *rule(const V *phase,uint64_t id) {
    for (size_t i=0;i<COUNT(phase);i++)
        if (opcode(VAL(phase,i))==id) return VAL(phase,i);
    return NULL;
}
static void assess_sample(V *s,V *cell,const V *sample) {
    V *phases=at(cell,FITNESS_DATA), *clean=at(phases,1), *clone=at(phases,2);
    double x=real_number(at(sample,1));
    if (!phases || !centre(x) || x<0) return;
    V *cells=at(s,INSTANCES), *owner=get(cells,at(cell,REPLICA_OF));
    if (!owner) owner=cell;
    V *group=at(owner,REPLICAS), *previous=at(owner,LAST_LOAD);
    size_t live=COUNT(group) ? 0 : 1;
    for (size_t i=0;i<COUNT(group);i++) {
        V *member=get(cells,VAL(group,i));
        if (member && number(at(member,STATUS))!=APOPTOSIS && !at(member,RETIRED)) ++live;
    }
    if (previous) {
        double y=real_number(at(previous,1));
        double threshold=real_number(at(arguments(rule(clone,123)),1));
        uint64_t delta=number(at(sample,4))-number(at(previous,4));
        if (live==1 && rule(clone,120) && x>=threshold && y>=threshold && delta<=1000)
            request_state(cell,CLONING,true);
        else if (rule(clean,121) && x<y && (!rule(clean,122) || live>1) && !pending(cell))
            request_state(cell,APOPTOSIS,true);
    }
    V *load=map(MAP); set(load,1,copy(at(sample,1))); set(load,4,copy(at(sample,4)));
    set(owner,LAST_LOAD,load);
}
