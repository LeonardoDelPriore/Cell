/* Replay only a closed register program, with fresh storage per input.
   No device, FIFO, policy callback or live Dream is visible in the trial. */
static bool replay_product(const V *code,const V *input,const V *expected,uint64_t *cost) {
    V *f=frame(), *sandbox=map(STATE_IMAGE), *cell=map(OBJECT), *k=index_key(1);
    V *local=copy(code), *regs=at(f,REG);
    Context ctx={sandbox,cell,f,k,local,{0},NULL};
    put(regs,copy(at(arguments(VAL(local,1)),2)),copy(input));
    size_t pc=2;
    while (pc+1<local->n && *cost<100000) {
        ++*cost;
        set(f,CURSOR,index_key(pc+1));
        execute(&ctx,VAL(local,pc));
        pc=number(at(f,CURSOR));
    }
    V *out=at(arguments(VAL(local,local->n-1)),2);
    V *value=get(regs,at(arguments(out),1));
    bool ok=pc==local->n-1 && !anomalous(local) && !anomalous(value) && equal(value,expected,true);
    drop(local); drop(k); drop(f); drop(cell); drop(sandbox);
    return ok;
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
static void evolve(V *parent,V *child) {
    if (!child || at(at(parent,DISABLED),FITNESS) || COUNT(at(parent,KERNELS))!=1 ||
        !at(at(parent,FITNESS_DATA),3) || COUNT(at(at(parent,FITNESS_DATA),3))) return;
    V *ks=at(parent,KERNELS), *code=VAL(ks,0), *candidate=product_variant(code);
    if (!candidate) return;
    increment(parent,FITNESS_RUNS);
    V *rows=at(parent,DREAM), *report=map(MAP);
    uint64_t before=0,after=0,tested=0;
    bool ok=valid_kernel(candidate,parent);
    for (size_t i=0;ok && i<COUNT(rows);i++) {
        V *key=KEY(rows,i), *answer=VAL(rows,i);
        if (!answer->domain || get(at(parent,WEIGHTS),key)) continue;
        ++tested;
        ok=centre(real_number(key)) && !anomalous(answer) &&
           replay_product(code,key,answer,&before) && replay_product(candidate,key,answer,&after);
    }
    ok=ok && tested && after<before;
    set(report,1,index_key(tested)); set(report,2,index_key(before));
    set(report,3,index_key(after)); set(report,4,index_key(ok));
    set(parent,EVOLUTION,copy(report)); set(child,EVOLUTION,report);
    if (!ok) { drop(candidate); return; }
    V *mutation=map(OBJECT);
    set(mutation,ID,copy(at(parent,ID))); set(mutation,AGE,copy(at(parent,AGE)));
    set(mutation,KERNELS,copy(ks));
    append(at(child,ANCESTRY),mutation);
    put(at(child,KERNELS),copy(KEY(ks,0)),candidate);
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
