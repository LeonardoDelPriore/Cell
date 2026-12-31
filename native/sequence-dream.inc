/* Numeric tissues learn from an actual traversal, not from adjoining cache
   entries. Each in-flight sample follows its own FIFO ordinal. */
static bool span(V *s,V *t,V *path,unsigned depth) {
    if (depth>32 || !t || at(t,SCHEMA) || at(t,SYMBOL)) return false;
    V *members=at(t,MEMBERS);
    /* A named cell may be wrapped in a one-member tissue without an order. */
    if (number(at(t,ORDER))!=1 && !(depth && COUNT(members)==1)) return false;
    for (size_t j=0;j<COUNT(members);++j) {
        V *ref=VAL(members,j);
        if (ref->domain==TISSUE_REF) {
            if (!span(s,at(tissues(s),number(ref)),path,depth+1)) return false;
        } else {
            V *member=at(at(s,INSTANCES),number(ref)), *ks=at(member,KERNELS);
            if (path->n>=4096 || COUNT(ks)!=1 || !pure_code(VAL(ks,0))) return false;
            append(path,copy(at(member,ID)));
        }
    }
    return COUNT(members)>0;
}
static void learn_span(V *s,const V *id,V *input,V *value) {
    V *memory=get(at(s,TISSUE_MEMORY),id), *key=num(CHANNEL,DREAM_MODEL);
    if (!memory) { drop(key); return; }
    if (!get(memory,key)) {
        V *bank=map(MAP); set(bank,DREAM,map(MAP)); put(memory,copy(key),bank);
    }
    V *bank=get(memory,key), *stats=model(bank);
    drop(key);
    double confidence=0;
    const V *guess=forecast(bank,input,&confidence);
    if (guess) {
        increment(stats,DREAM_CHECKS);
        if (equal(guess,value,false)) increment(stats,DREAM_CORRECT);
    }
    increment(stats,DREAM_COMPUTED);
    put(at(bank,DREAM),copy(input),copy(value));
}
static void advance_samples(Context *ctx,V *port,V *value) {
    V *f=ctx->frame, *sample=at(f,LEARNING), *input=at(sample,1);
    if (!input || at(sample,3) || !value->domain || anomalous(value) || anomalous(ctx->code)) return;
    V *s=ctx->s, *cell=ctx->cell, *ts=tissues(s);
    V *id=at(cell,REPLICA_OF) ? at(cell,REPLICA_OF) : at(cell,ID);
    V *progress=map(MAP);
    for (size_t i=0;i<COUNT(ts);++i) {
        V *tid=KEY(ts,i), *path=map(MAP);
        if (span(s,VAL(ts,i),path,0)) {
            V *prior=get(at(f,TRANSIT),tid);
            size_t pos=(size_t)number(at(prior,1));
            if (!equal(at(path,pos+1),id,false)) pos=0;
            if (equal(at(path,pos+1),id,false)) {
                V *origin=pos ? at(prior,2) : input;
                if (pos+1==path->n) learn_span(s,tid,origin,value);
                else {
                    V *item=map(MAP);
                    set(item,1,index_key(pos+1)); set(item,2,copy(origin));
                    put(progress,copy(tid),item);
                }
            }
        }
        drop(path);
    }
    V *turn=at(f,TURN), *q=get(at(cell,OUTPUTS),port);
    if (progress->n && turn) set(turn,TRANSIT,progress);
    else if (progress->n && COUNT(q)) {
        if (!at(cell,FLOW_OUT)) set(cell,FLOW_OUT,map(MAP));
        put(at(cell,FLOW_OUT),copy(KEY(q,q->n-1)),progress);
    } else drop(progress);
}
