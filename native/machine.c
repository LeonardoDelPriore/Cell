#include "cell.h"
#include <stdlib.h>
#include <string.h>
#include "font.h"
#include "clock.inc"

const char *const cell_fields[]={
    "TIME","YEAR","ERA","ELAPSED","ZONE","MONTH","DAY","HOUR","MINUTE","SECOND",
    "TEXT","OFFSET","DST","SOURCE","RESOLUTION","ACCURACY","type","version","aliases","rows","CLOCK",NULL
};

/* Resolve membership by ID, never by comparing code. */
static bool reference(const V *p, const V *ref, unsigned depth, size_t *visits) {
    if (!number(ref) || depth>32 || ++*visits>CELL_NODES) return false;
    if (ref->domain==CELL_REF) return at(at(p,CELLS),number(ref))!=NULL;
    if (ref->domain!=TISSUE_REF) return false;
    V *members=at(at(at(p,TISSUES),number(ref)),MEMBERS);
    if (!members || !members->dict) return false;
    V *t=at(at(p,TISSUES),number(ref)), *plan=at(t,ORDER);
    if (!plan) return false;
    if (plan->dict) {
        for (size_t j=0; j<=plan->n; ++j) {
            V *edge=j==plan->n ? t : VAL(plan,j);
            if (edge==t && at(t,SCHEMA)) {
                for (int field=SOURCE; field<=TARGET; ++field) {
                    V *ends=at(t,field);
                    if (!ends || !ends->dict) return false;
                    for (size_t i=0; i<ends->n; ++i) {
                        uint64_t k=number(VAL(ends,i));
                        if (!k || k>members->n) return false;
                    }
                }
                continue;
            }
            for (int field=SOURCE; field<=TARGET; ++field) {
                uint64_t k=number(at(edge,field));
                if (!k || k>members->n) return false;
            }
        }
    } else if (number(plan)>1 || (!number(plan) && members->n!=1)) return false;
    for (size_t i=0; i<members->n; ++i)
        if (!reference(p,VAL(members,i),depth+1,visits)) return false;
    return true;
}
static bool dictionary(const V *v, uint64_t domain) {
    return v && v->dict && v->domain==domain;
}
/* Positions in code and operand lists are dense. Kernel keys, Dream and
   connector keys are ordinary, potentially sparse, typed dictionaries. */
static bool sequence(const V *v,uint64_t domain) {
    if (!dictionary(v,domain)) return false;
    for (size_t i=0;i<v->n;++i)
        if (KEY(v,i)->domain!=NUMBER || number(KEY(v,i))!=i+1) return false;
    return true;
}
static bool valid_expression(const V *v,unsigned depth,bool audio) {
    if (!v || depth>CELL_DEPTH) return false;
    if (v->domain==REFERENCE && (!valid_reference(v) ||
        (number(KEY(v,0))==SOUND && !audio))) return false;
    if (v->domain==CODE) return v->dict; /* inert data until explicitly installed */
    for (size_t i=0;i<COUNT(v);++i)
        if (!valid_expression(VAL(v,i),depth+1,audio)) return false;
    return true;
}
static bool valid_kernel(const V *code,const V *owner) {
    if (!sequence(code,CODE) || !code->n) return false;
    for (size_t i=0;i<code->n;++i) {
        const V *ins=VAL(code,i);
        if (ins->domain!=REFERENCE || !valid_expression(ins,0,number(at(owner,ENDPOINT))==2))
            return false;
    }
    return true;
}
static bool valid_genome(const V *g) {
    V *ks=at(g,KERNELS);
    if (!dictionary(g,GENOME) || (at(g,ENDPOINT) && !device_name(g)) ||
        !dictionary(ks,MAP) || !dictionary(at(g,DREAM),MAP)) return false;
    for (size_t i=0;i<ks->n;++i) if (!valid_kernel(VAL(ks,i),g)) return false;
    return true;
}
bool validate(const V *p) {
    size_t visits=0;
    if (!dictionary(p,PROGRAM) || !dictionary(at(p,DOMAINS),MAP) ||
        (at(p,MATERIAL) && !valid_genome(at(p,MATERIAL)))) return false;
    V *cells=at(p,CELLS), *tissues=at(p,TISSUES), *links=at(p,LINKS);
    if (!COUNT(cells) || !dictionary(cells,MAP) || !dictionary(tissues,MAP) || !dictionary(links,MAP)) return false;
    for (size_t i=0; i<cells->n; ++i)
        if (KEY(cells,i)->domain!=NUMBER || !number(KEY(cells,i)) ||
            !valid_genome(VAL(cells,i))) return false;
    for (size_t i=0; i<tissues->n; ++i) {
        if (KEY(tissues,i)->domain!=NUMBER || !dictionary(VAL(tissues,i),OBJECT) ||
            !sequence(at(VAL(tissues,i),MEMBERS),MAP)) return false;
        V *r=num(TISSUE_REF,number(KEY(tissues,i)));
        bool valid=reference(p,r,0,&visits);
        drop(r);
        if (!valid) return false;
    }
    for (size_t i=0; i<links->n; ++i) {
        V *edge=VAL(links,i), *a=at(edge,SOURCE);
        if (!a || (a->domain && !reference(p,a,0,&visits)) || !reference(p,at(edge,TARGET),0,&visits)) return false;
    }
    return true;
}
static void transition(V *object,uint64_t state) {
    if (number(at(object,STATUS))==state) return;
    set(object,PRIOR_STATUS,copy(at(object,STATUS)));
    set(object,STATUS,index_key(state));
}
static V *frame(void) {
    V *f=map(OBJECT);
    set(f,CURSOR,index_key(0)); set(f,STATUS,index_key(BIRTH));
    set(f,REG,map(MAP));
    return f;
}
V *instance(const V *genome, uint64_t id, const V *mother) {
    V *c=map(OBJECT);
    set(c,ID,index_key(id));
    set(c,PARENT,mother ? copy(at(mother,PARENT)) : index_key(id));
    set(c,GENETICS,mother ? copy(at(mother,GENETICS)) : num(CELL_REF,id));
    set(c,AGE,index_key(0)); set(c,STATUS,index_key(BIRTH));
    set(c,DREAM,copy(at(mother ? mother : genome,DREAM)));
    set(c,KERNELS,copy(at(mother ? mother : genome,KERNELS)));
    set(c,EXPERIENCES,mother ? copy(at(mother,EXPERIENCES)) : map(MAP));
    set(c,FRAME,map(MAP));
    set(c,DISABLED,map(MAP)); set(c,REQUESTS,map(MAP));
    const V *inherited=mother ? mother : genome;
    if (at(inherited,FITNESS_DATA)) set(c,FITNESS_DATA,copy(at(inherited,FITNESS_DATA)));
    if (at(inherited,DREAM_MODEL)) set(c,DREAM_MODEL,copy(at(inherited,DREAM_MODEL)));
    if (at(inherited,WEIGHTS)) set(c,WEIGHTS,copy(at(inherited,WEIGHTS)));
    if (at(genome,SYMBOL)) set(c,SYMBOL,copy(at(genome,SYMBOL)));
    if (at(genome,ENDPOINT)) set(c,ENDPOINT,copy(at(genome,ENDPOINT)));
    V *ks=at(c,KERNELS);
    for (size_t i=0; i<ks->n; ++i) {
        V *code=VAL(ks,i);
        drop(code->anomaly); code->anomaly=NULL;
        put(at(c,FRAME),copy(KEY(ks,i)),frame());
    }
    set(c,ANCESTRY,mother ? copy(at(mother,ANCESTRY)) : map(MAP));
    set(c,ORIGIN_ID,mother ? copy(at(mother,ORIGIN_ID)) : map(ORIGIN));
    if (!mother) {
        V *origin=at(c,ORIGIN_ID);
        set(origin,ID,index_key(id)); set(origin,PARENT,index_key(id)); set(origin,AGE,index_key(0));
        if (at(genome,SOURCE_ID)) set(origin,SOURCE_ID,copy(at(genome,SOURCE_ID)));
    }
    for (int i=INPUTS; i<=LAST; ++i) set(c,i,map(MAP));
    return c;
}
V *replicate(V *image, const V *mother) {
    uint64_t id=number(at(image,NEXT_ID));
    if (!mother || number(at(mother,STATUS))==APOPTOSIS || !id || id==UINT64_MAX || at(at(image,INSTANCES),id)) return NULL;
    uint64_t genome=number(at(mother,GENETICS));
    V *g=genome ? at(at(at(image,PROGRAM_IMAGE),CELLS),genome) : at(at(image,PROGRAM_IMAGE),MATERIAL);
    if (at(mother,IMPORTED)) g=(V *)mother;
    if (!g || at(image,INSTANCES)->n>=4096) return NULL;
    V *c=instance(g,id,mother);
    if (at(mother,IMPORTED)) set(c,IMPORTED,index_key(1));
    set(at(image,INSTANCES),id,c);
    set(image,NEXT_ID,index_key(id+1));
    return c;
}
static V *queue(V *c, int field, const V *key) {
    V *ports=at(c,field);
    if (!get(ports,key)) put(ports,copy(key),map(MAP));
    return get(ports,key);
}
static V *shift(V *q) {
    if (!COUNT(q)) return null_value();
    V *v=copy(VAL(q,0));
    erase(q,KEY(q,0));
    return v;
}
static void enqueue(V *q, const V *x) {
    uint64_t id=COUNT(q) ? number(KEY(q,q->n-1))+1 : 1;
    set(q,id,copy(x));
}
bool send_input(V *c, const V *key, const V *value) {
    if (!c || !key || !value || !at(c,INPUTS) || number(at(c,STATUS))==APOPTOSIS) return false;
    if (number(at(c,STATUS))==ASLEEP) transition(c,RUNNING);
    if (at(c,IDLE_SINCE)) set(c,IDLE_SINCE,null_value());
    enqueue(queue(c,INPUTS,key),value);
    V *fs=at(c,FRAME);
    for (size_t i=0; i<COUNT(fs); ++i) {
        V *f=VAL(fs,i);
        uint64_t state=number(at(f,STATUS));
        if (state==ASLEEP) transition(f,RUNNING);
        /* One turn can inspect several channels. Only successive deliveries
           on the same inlet queue additional turns before a read. */
        if (state!=WAITING) {
            if (!at(f,ARRIVALS)) set(f,ARRIVALS,map(MAP));
            V *counts=at(f,ARRIVALS);
            put(counts,copy(key),index_key(number(get(counts,key))+1));
        }
    }
    return true;
}
static V *tissues(V *s) {
    V *live=at(s,LIVE_TISSUES);
    return live ? live : at(at(s,PROGRAM_IMAGE),TISSUES);
}
static bool endpoints(V *s, const V *ref, bool last, V *result, unsigned depth) {
    if (!ref || depth>32 || result->n>=4096) return false;
    if (ref->domain==CELL_REF) {
        if (!at(at(s,INSTANCES),number(ref))) return false;
        append(result,index_key(number(ref)));
        return true;
    }
    V *t=at(tissues(s),number(ref)), *m=at(t,MEMBERS);
    if (!m || !m->dict) return false;
    if (!m->n) return true;
    V *ends=at(t,last ? TARGET : SOURCE);
    if (!ends) return endpoints(s,VAL(m,last ? m->n-1 : 0),last,result,depth+1);
    for (size_t i=0; i<(ends->dict ? ends->n : 1); ++i) {
        uint64_t k=number(ends->dict ? VAL(ends,i) : ends);
        if (!k || k>m->n || !endpoints(s,VAL(m,k-1),last,result,depth+1)) return false;
    }
    return true;
}
/* A scope owns one FIFO per observed emitter. All positions within the
   scope advance the same cursor. A second scope gets an independent copy. */
static uint64_t opcode(const V *v);
static V *arguments(const V *v);
static V *single_cell(V *s,const V *ref) {
    for (unsigned depth=0; ref && depth<=32; ++depth) {
        if (ref->domain==CELL_REF) return at(at(s,INSTANCES),number(ref));
        if (ref->domain!=TISSUE_REF) return NULL;
        V *m=at(at(tissues(s),number(ref)),MEMBERS);
        if (COUNT(m)!=1) return NULL;
        ref=VAL(m,0);
    }
    return NULL;
}
static V *channel_for(V *s,const V *source,const V *scope,bool create) {
    V *sender=single_cell(s,source);
    if (!sender || !scope) return NULL;
    V *all=at(s,WATCHES), *key=at(sender,ID), *channels=get(all,key);
    if (!channels && create) {
        channels=map(MAP);
        put(all,copy(key),channels);
    }
    if (!channels) return NULL;
    if (create && !get(channels,scope)) put(channels,copy(scope),map(MAP));
    return get(channels,scope);
}
static bool listen(V *s,V *cell,const V *scope) {
    V *ks=at(cell,KERNELS);
    for (size_t j=0; j<COUNT(ks); ++j) {
        V *code=VAL(ks,j);
        for (size_t k=0; k<COUNT(code); ++k) {
            V *op=VAL(code,k);
            if (opcode(op)!=OBSERVE) continue;
            if (!channel_for(s,at(arguments(op),1),scope,true)) return false;
            if (!at(cell,LISTEN_SCOPE)) set(cell,LISTEN_SCOPE,copy(scope));
        }
    }
    return true;
}
/* Direct links subscribe to each position of a linear tissue. Completion
   advances the occurrence, independently of the destination's identity. */
static bool position_link(V *s,const V *edge) {
    V *src=at(edge,SOURCE), *dest=at(edge,TARGET);
    if (!at(edge,DIRECT) || src->domain!=TISSUE_REF) return false;
    V *t=at(tissues(s),number(src)), *members=at(t,MEMBERS);
    if (at(t,SYMBOL) || number(at(t,ORDER))!=1 || !COUNT(members) || at(t,SCHEMA)) return false;
    if (dest->domain==TISSUE_REF) {
        V *target=at(tissues(s),number(dest));
        if (number(at(target,ORDER)) || at(target,SCHEMA)) return false;
    }
    if (!single_cell(s,dest)) return false;
    for (size_t j=0; j<members->n; ++j)
        if (!single_cell(s,VAL(members,j))) return false;
    return true;
}
static bool prepare_sequences(V *s) {
    V *ts=tissues(s), *links=at(at(s,PROGRAM_IMAGE),LINKS), *cells=at(s,INSTANCES);
    V *tracks=map(MAP);
    set(s,TRACKS,tracks); set(s,WATCHES,map(MAP));
    for (size_t i=0;i<ts->n;++i) {
        if (!at(VAL(ts,i),SYMBOL)) continue;
        uint64_t id=number(KEY(ts,i));
        V *track=map(OBJECT), *ports=map(MAP);
        set(ports,1,map(MAP)); set(track,OUTPUTS,ports);
        set(track,SYMBOL,index_key(1));
        for (size_t j=0;j<COUNT(links);++j) {
            V *edge=VAL(links,j), *dest=at(edge,TARGET);
            if (dest->domain==TISSUE_REF && number(dest)==id && !at(edge,ACTION))
                set(track,SOURCE,index_key(1));
        }
        set(tracks,id,track);
    }

    for (size_t i=0; i<COUNT(links); ++i) {
        V *edge=VAL(links,i), *a=at(edge,SOURCE), *b=at(edge,TARGET);
        if (!position_link(s,edge)) continue;
        V *target=single_cell(s,b);
        V *track=at(tracks,number(a));
        if (!track) {
            track=map(OBJECT); set(track,TARGET,map(MAP));
            set(tracks,number(a),track);
        }
        /* Reserve the receiving FIFO before BIRTH. An empty inlet and an
           inlet holding the startup NULL are distinct states. */
        V *port=index_key(1);
        queue(target,INPUTS,port);
        drop(port);
        append(at(track,TARGET),copy(at(target,ID)));
        for (size_t j=0; j<links->n; ++j) {
            V *back=VAL(links,j);
            if (!equal(at(back,TARGET),a,false)) continue;
            if (at(back,FEEDBACK) && equal(at(back,SOURCE),b,false)) set(track,FEEDBACK,index_key(1));
            else if (!at(back,FEEDBACK)) set(track,SOURCE,index_key(1));
        }
    }
    for (size_t i=0; i<ts->n; ++i) {
        V *t=VAL(ts,i), *m=at(t,MEMBERS);
        if (!number(at(t,ORDER)) && !at(t,SCHEMA)) continue;
        V *scope=num(TISSUE_REF,number(KEY(ts,i)));
        for (size_t j=0; j<COUNT(m); ++j) {
            V *cell=single_cell(s,VAL(m,j));
            if (!cell) continue;
            if (!listen(s,cell,scope)) { drop(scope); return false; }
            if (at(tracks,number(scope))) {
                V *port=index_key(1);
                queue(cell,INPUTS,port);
                if (!at(cell,DESTINATIONS)) set(cell,DESTINATIONS,map(MAP));
                V *targets=at(at(tracks,number(scope)),TARGET);
                for (size_t k=0; k<COUNT(targets); ++k)
                    put(at(cell,DESTINATIONS),copy(VAL(targets,k)),index_key(1));
                drop(port);
            }
        }
        drop(scope);
    }
    for (size_t i=0; i<cells->n; ++i) {
        V *cell=VAL(cells,i);
        if (at(cell,LISTEN_SCOPE)) continue;
        V *scope=num(CELL_REF,number(at(cell,ID)));
        bool ok=listen(s,cell,scope);
        drop(scope);
        if (!ok) return false;
    }
    return true;
}
static void follow_sample(V *cell,const V *port,const V *sample) {
    if (!sample || !cell) return;
    V *q=get(at(cell,INPUTS),port);
    if (!COUNT(q)) return;
    if (!at(cell,FLOW_IN)) set(cell,FLOW_IN,map(MAP));
    V *ports=at(cell,FLOW_IN);
    if (!get(ports,port)) put(ports,copy(port),map(MAP));
    put(get(ports,port),copy(KEY(q,q->n-1)),copy(sample));
}
static bool start_position(V *s,uint64_t scope,uint64_t position,const V *value) {
    V *m=at(at(tissues(s),scope),MEMBERS);
    if (!COUNT(m) && position==1 && at(at(at(s,TRACKS),scope),SYMBOL)) {
        V *empty=blob(BRIDGE_TEXT,"",0);
        enqueue(at(at(at(at(s,TRACKS),scope),OUTPUTS),1),empty);
        drop(empty); return true;
    }
    if (!position || position>COUNT(m)) return false;
    V *cell=single_cell(s,VAL(m,position-1));
    if (!cell) return false;
    V *port=index_key(1);
    send_input(cell,port,value);
    V *q=queue(cell,INPUTS,port), *turn=map(OBJECT);
    drop(port);
    set(turn,LISTEN_SCOPE,num(TISSUE_REF,scope)); set(turn,ORDINAL,index_key(position));
    if (!at(cell,PASSAGES)) set(cell,PASSAGES,map(MAP));
    put(at(cell,PASSAGES),copy(KEY(q,q->n-1)),turn);
    return true;
}
static void advance_position(V *s,V *frame) {
    V *turn=at(frame,TURN);
    if (!turn) return;
    uint64_t scope=number(at(turn,LISTEN_SCOPE)), next=number(at(turn,ORDINAL))+1;
    V *values=at(turn,EMITTED), *members=at(at(tissues(s),scope),MEMBERS);
    V *track=at(at(s,TRACKS),scope);
    if (at(track,SYMBOL) && next>COUNT(members)) {
        for (size_t i=0;i<COUNT(values);++i) enqueue(at(at(track,OUTPUTS),1),VAL(values,i));
    }
    else {
        if (next>COUNT(members) && at(track,FEEDBACK)) next=1;
        if (next<=COUNT(members))
            for (size_t i=0; i<COUNT(values); ++i) {
                if (start_position(s,scope,next,VAL(values,i)) && at(turn,TRANSIT)) {
                    V *port=index_key(1);
                    follow_sample(single_cell(s,VAL(members,next-1)),port,at(turn,TRANSIT));
                    drop(port);
                }
            }
    }
    V *key=index_key(TURN); erase(frame,key); drop(key);
}
static bool exports_to(const V *s, const V *source) {
    V *links=at(at(s,PROGRAM_IMAGE),LINKS);
    for (size_t i=0; i<links->n; ++i) {
        V *e=VAL(links,i);
        if (at(e,EXPORT_GRAPH) && equal(at(e,SOURCE),source,false)) return true;
    }
    return false;
}
static bool export_graph(V *s, const V *source) {
    V *links=at(at(s,PROGRAM_IMAGE),LINKS);
    for (size_t i=0; i<links->n; ++i) {
        V *e=VAL(links,i);
        if (!at(e,EXPORT_GRAPH) || !equal(at(e,SOURCE),source,false)) continue;
        V *packet=pack_graph(s,source,number(at(e,EXPORT_GRAPH))!=0);
        V *dest=map(MAP), *key=index_key(1);
        bool ok=packet && endpoints(s,at(e,TARGET),false,dest,0);
        for (size_t j=0; ok && j<dest->n; ++j)
            ok=send_input(get(at(s,INSTANCES),VAL(dest,j)),key,packet);
        drop(dest); drop(key); drop(packet);
        if (!ok) return false;
    }
    return true;
}
static bool stimulate(V *s, const V *target) {
    if (exports_to(s,target)) return export_graph(s,target);
    if (target->domain==TISSUE_REF && at(at(s,TRACKS),number(target))) {
        V *x=null_value();
        bool ok=start_position(s,number(target),1,x);
        drop(x); return ok;
    }
    V *dest=map(MAP), *key=index_key(1), *value=null_value();
    bool ok=endpoints(s,target,false,dest,0);
    if (ok) for (size_t i=0; i<dest->n; ++i)
        if (!device_source(get(at(s,INSTANCES),VAL(dest,i))))
            send_input(get(at(s,INSTANCES),VAL(dest,i)),key,value);
    drop(dest); drop(key); drop(value);
    return ok;
}
/* Allocate ports from the plan, never from the number of existing FIFOs.
   Queues, last output and SIGNAL belong to instances, including detached ones. */
static uint64_t port(V *counts, uint64_t id, bool reuse) {
    uint64_t n=number(at(counts,id));
    if (!reuse || !n) set(counts,id,index_key(++n));
    return n;
}
typedef struct { V *routes,*inputs,*outputs; } Wiring;
static V *sender(const V *s,V *edge) {
    V *ref=at(edge,SOURCE);
    return ref->domain==TISSUE_REF ? at(at(s,TRACKS),number(ref)) : get(at(s,INSTANCES),ref);
}
static bool wire(V *s, Wiring *w, V *a, V *b, bool serial, bool fork, V *control) {
    V *src=map(MAP), *dst=map(MAP);
    bool text=a->domain==TISSUE_REF && at(at(tissues(s),number(a)),SYMBOL);
    bool ok=text || endpoints(s,a,true,src,0);
    if (text) append(src,copy(a));
    if (control) append(dst,copy(b));
    else if (!endpoints(s,b,false,dst,0)) ok=false;
    /* An empty upstream tissue still leaves an inlet at its destination. */
    if (!control && !src->n && ok) {
        V *key=index_key(1);
        for (size_t j=0; j<dst->n; ++j) queue(get(at(s,INSTANCES),VAL(dst,j)),INPUTS,key);
        drop(key);
    }
    for (size_t i=0; ok && i<src->n; ++i) for (size_t j=0; j<dst->n; ++j) {
        if (w->routes->n>=4096) { ok=false; break; }
        uint64_t from=number(VAL(src,i)), to=number(VAL(dst,j));
        V *e=map(OBJECT);
        set(e,SOURCE,copy(VAL(src,i))); set(e,TARGET,copy(VAL(dst,j)));
        if (!control && b->domain==TISSUE_REF && at(at(s,TRACKS),number(b)))
            set(e,TURN,copy(b));
        /* Separate direct passages allocate separate outputs. Only device
           inputs broadcast one event, as do explicit forks in the layout. */
        bool broadcast=!text && device_source(at(at(s,INSTANCES),from));
        set(e,OUTPUT,index_key(text ? 1 : port(w->outputs,from,fork || broadcast || j>0)));
        if (control) {
            if (at(control,ACTION)) set(e,ACTION,copy(at(control,ACTION)));
            else set(e,EXPORT_GRAPH,index_key(1));
            if (at(control,WRAP)) set(e,WRAP,copy(at(control,WRAP)));
            if (at(control,SELECTED)) set(e,SELECTED,copy(at(control,SELECTED)));
        } else set(e,INPUT,index_key(port(w->inputs,to,serial || i>0)));
        append(w->routes,e);
    }
    drop(src); drop(dst);
    return ok;
}
/* A Kernel owns the selected endpoint across subsequent topology rebuilds.
   Keep the FIFOs on the cells, never on this replaceable list of edges. */
static bool touches(const V *edge,const V *id,int side,const V *key) {
    return equal(at(edge,side==INPUT ? TARGET : SOURCE),id,false) &&
           equal(at(edge,side),key,false);
}
static bool occupied(const V *routes,const V *id,int side,const V *key) {
    for (size_t i=0;i<COUNT(routes);++i)
        if (touches(VAL(routes,i),id,side,key)) return true;
    return false;
}
static bool reconnect(V *s) {
    Wiring w={map(MAP),map(MAP),map(MAP)};
    V *ts=tissues(s), *cells=at(s,INSTANCES), *links=at(at(s,PROGRAM_IMAGE),LINKS);
    bool ok=true;
    for (size_t i=0; ok && i<COUNT(ts); ++i) {
        V *t=VAL(ts,i), *m=at(t,MEMBERS), *plan=at(t,ORDER);
        if (!plan || !m || !m->dict) { ok=false; break; }
        if (get(at(s,TRACKS),KEY(ts,i))) continue;
        if (plan->dict) {
            for (size_t j=0; ok && j<plan->n; ++j) {
                V *edge=VAL(plan,j);
                uint64_t a=number(at(edge,SOURCE)), b=number(at(edge,TARGET));
                if (!a || !b || a>m->n || b>m->n) { ok=false; break; }
                ok=wire(s,&w,VAL(m,a-1),VAL(m,b-1),number(at(edge,PORT))!=0,
                        number(at(edge,ORDINAL))!=0,NULL);
            }
        } else for (size_t j=1; ok && j<m->n; ++j)
            ok=wire(s,&w,VAL(m,j-1),VAL(m,j),false,false,NULL);
    }
    for (size_t i=0; ok && i<COUNT(links); ++i) {
        V *e=VAL(links,i), *a=at(e,SOURCE);
        V *target=at(e,TARGET);
        if (at(e,FEEDBACK) && target->domain==TISSUE_REF && at(at(s,TRACKS),number(target))) continue;
        V *track=a->domain==TISSUE_REF ? at(at(s,TRACKS),number(a)) : NULL;
        if (track && position_link(s,e)) continue;
        if (at(e,EXPORT_GRAPH)) {
            /* The channel exists even before the first dynamic export. */
            V *ends=map(MAP), *key=index_key(1);
            ok=endpoints(s,target,false,ends,0);
            for (size_t j=0; ok && j<ends->n; ++j) queue(get(cells,VAL(ends,j)),INPUTS,key);
            drop(ends); drop(key);
            continue;
        }
        bool control=at(e,ACTION) || exports_to(s,target);
        if (a->domain) ok=wire(s,&w,a,target,false,false,control ? e : NULL);
    }
    if (ok) {
        for (size_t i=0; i<w.routes->n; ++i) {
            V *e=VAL(w.routes,i);
            queue(sender(s,e),OUTPUTS,at(e,OUTPUT));
            if (at(e,EXPORT_GRAPH)) continue;
            if (!at(e,ACTION)) queue(get(cells,at(e,TARGET)),INPUTS,at(e,INPUT));
            else {
                V *dest=map(MAP), *key=index_key(1);
                if (!endpoints(s,at(e,TARGET),false,dest,0)) ok=false;
                for (size_t j=0; j<dest->n; ++j) queue(get(cells,VAL(dest,j)),INPUTS,key);
                drop(dest); drop(key);
            }
        }
    }
    if (ok && at(s,OVERRIDES)) {
        V *saved=at(s,OVERRIDES), *old=at(s,ROUTES), *merged=map(MAP);
        for (size_t i=0;i<COUNT(w.routes);++i) {
            V *e=VAL(w.routes,i);
            if (!occupied(saved,at(e,SOURCE),OUTPUT,at(e,OUTPUT)) &&
                (!at(e,INPUT) || !occupied(saved,at(e,TARGET),INPUT,at(e,INPUT))))
                append(merged,copy(e));
        }
        for (size_t i=0;i<COUNT(old);++i)
            if (at(VAL(old,i),REWIRED)) append(merged,copy(VAL(old,i)));
        drop(w.routes); w.routes=merged;
    }
    if (ok) for (size_t i=COUNT(w.routes);i;--i) {
        V *e=VAL(w.routes,i-1);
        V *to=at(e,INPUT) ? get(cells,at(e,TARGET)) : NULL;
        if (number(at(to,STATUS))==APOPTOSIS || at(sender(s,e),RETIRED))
            erase(w.routes,KEY(w.routes,i-1));
    }
    if (ok) set(s,ROUTES,w.routes);
    else drop(w.routes);
    drop(w.inputs); drop(w.outputs);
    return ok;
}
V *machine_string(const char *text) {
    const unsigned char *p=(const unsigned char *)text;
    V *value=map(STREAM_VALUE);
    while (*p) {
        V *ch=cell_character(&p);
        if (!ch) { drop(value); return NULL; }
        append(value,ch);
    }
    return value;
}
bool machine_identity(V *s,const char *name) {
    if (!s || !name || !*name || strlen(name)>128) return false;
    V *id=machine_string(name);
    if (!id) return false;
    set(s,HOST_NAME,id); set(s,HOST_VERSION,machine_string(CELL_VERSION));
    return true;
}
bool remote_output(V *cell,const V *port,const V *value) {
    if (!at(cell,REMOTE_TO) || !port || !value) return false;
    enqueue(queue(cell,OUTPUTS,port),value);
    put(at(cell,LAST),copy(port),copy(value));
    return true;
}
V *birth(const V *program) {
    return birth_with_inlet(program,0);
}
V *birth_with_inlet(const V *program,uint64_t external) {
    if (!validate(program)) return NULL;
    V *s=map(STATE_IMAGE), *cells=map(MAP);
    const char *setting=getenv("CELL_DREAM_TOLERANCE");
    if (setting && *setting) {
        char *end;
        double tolerance=strtod(setting,&end);
        if (end==setting || *end || !dream_tolerance(s,tolerance)) { drop(cells); drop(s); return NULL; }
    }
    machine_identity(s,"local");
    set(s,PROGRAM_IMAGE,copy(program)); set(s,INSTANCES,cells);
    set(s,ROUTES,map(MAP)); set(s,CLOCK,index_key(0));
    set(s,TISSUE_MEMORY,map(MAP)); set(s,ORGANISM_MEMORY,map(MAP));
    uint64_t max=0;
    V *gs=at(program,CELLS);
    for (size_t i=0; i<gs->n; ++i) {
        uint64_t id=number(KEY(gs,i));
        if (id>max) max=id;
        V *cell=instance(VAL(gs,i),id,NULL), *base=at(VAL(gs,i),TEMPLATE_ID);
        if (base) {
            set(cell,PARENT,index_key(number(base)));
            V *parent=at(cells,number(base));
            if (parent) set(cell,ORIGIN_ID,copy(at(parent,ORIGIN_ID)));
        }
        set(cells,id,cell);
    }
    set(s,NEXT_ID,index_key(max+1));
    V *ts=at(program,TISSUES), *links=at(program,LINKS);
    set(s,LIVE_TISSUES,copy(ts));
    for (size_t i=0; i<ts->n; ++i) put(at(s,TISSUE_MEMORY),copy(KEY(ts,i)),map(MAP));
    if (!prepare_sequences(s) || !reconnect(s)) { drop(s); return NULL; }
    V *tracks=at(s,TRACKS);
    /* A direct root receives one actual NULL, even when its first instruction
       is not READ INPUT. Tracks have their own start_position below. */
    bool explicit_entry=false;
    for (size_t i=0;i<links->n;++i)
        if (!at(VAL(links,i),SOURCE)->domain) explicit_entry=true;
    if (!explicit_entry) for (size_t i=0;i<links->n;++i) {
        V *e=VAL(links,i), *source=at(e,SOURCE);
        if (!at(e,DIRECT) || source->domain!=TISSUE_REF ||
            at(tracks,number(source)) || at(e,FEEDBACK) || at(e,ACTION)) continue;
        /* Look through nested tissues. Reconnecting has already reserved
           the input FIFOs of every downstream endpoint. Sending the first
           NULL reserves its FIFO too, so a shared root starts only once. */
        V *dest=map(MAP), *key=index_key(1), *value=null_value();
        bool ok=endpoints(s,source,false,dest,0);
        for (size_t j=0;ok && j<dest->n;++j) {
            V *cell=get(cells,VAL(dest,j));
            if (number(at(cell,ID))!=external && !COUNT(at(cell,INPUTS)) && !device_source(cell))
                ok=send_input(cell,key,value);
        }
        drop(dest); drop(key); drop(value);
        if (!ok) { drop(s); return NULL; }
    }
    for (size_t i=0; i<tracks->n; ++i) {
        if (at(VAL(tracks,i),SOURCE)) continue;
        V *initial=null_value();
        bool ok=start_position(s,number(KEY(tracks,i)),1,initial);
        drop(initial);
        if (!ok) { drop(s); return NULL; }
    }
    for (size_t i=0; i<links->n; ++i) {
        V *e=VAL(links,i);
        if (at(e,EXPORT_GRAPH)) {
            V *source=at(e,SOURCE);
            bool initial=true;
            for (size_t j=0; j<links->n; ++j) {
                V *other=VAL(links,j);
                if (equal(at(other,TARGET),source,false) ||
                    (j<i && at(other,EXPORT_GRAPH) && equal(at(other,SOURCE),source,false))) initial=false;
            }
            if (initial && !export_graph(s,source)) { drop(s); return NULL; }
            continue;
        }
        if (!at(e,SOURCE)->domain && !stimulate(s,at(e,TARGET))) { drop(s); return NULL; }
    }
    return s;
}
bool change_members(V *s, const V *target, const V *ref, unsigned action) {
    V *ts=at(s,LIVE_TISSUES), *old=at(ts,number(target));
    if (!old || !target || target->domain!=TISSUE_REF || action<PUSH_BACK || action>POP_FRONT)
        return false;
    if (action<=PUSH_FRONT && (!ref ||
        (ref->domain==CELL_REF ? !at(at(s,INSTANCES),number(ref)) :
         ref->domain!=TISSUE_REF || !at(ts,number(ref))))) return false;
    V *updated=copy(old);
    if (!edit_order(updated,ref,action)) { drop(updated); return false; }
    if (equal(old,updated,true)) { drop(updated); return true; }
    V *saved=copy(old);
    set(ts,number(target),updated);
    if (!reconnect(s)) { set(ts,number(target),saved); return false; }
    drop(saved);
    return true;
}
static uint64_t opcode(const V *v);
static bool pending(V *c);
static bool busy(V *s, V *ref, unsigned depth) {
    if (!ref || depth>32) return false;
    if (ref->domain==TISSUE_REF) {
        V *m=at(at(tissues(s),number(ref)),MEMBERS);
        for (size_t i=0; i<COUNT(m); ++i) if (busy(s,VAL(m,i),depth+1)) return true;
    } else {
        V *c=at(at(s,INSTANCES),number(ref)), *fs=at(c,FRAME);
        for (size_t i=0; i<COUNT(fs); ++i) {
            V *f=VAL(fs,i);
            V *code=get(at(c,KERNELS),KEY(fs,i));
            if (COUNT(code) && opcode(VAL(code,code->n-1))==SLEEP &&
                number(at(f,STATUS))==RUNNING && (pending(c) || number(at(f,CONSUMED)))) return true;
        }
    }
    return false;
}
static bool add_symbol(V *s,V *target,V *value,unsigned mode) {
    V *cells=at(s,INSTANCES);
    for (size_t i=0;i<cells->n;++i) {
        V *c=VAL(cells,i);
        if (!equal(at(c,SYMBOL),value,true)) continue;
        V *ref=num(CELL_REF,number(at(c,ID)));
        bool ok=change_members(s,target,ref,mode);
        drop(ref); return ok;
    }
    uint64_t id=number(at(s,NEXT_ID));
    if (!import_graph(s,target,value,mode,0)) return false;
    V *cell=at(cells,id);
    if (!cell) return false;
    set(cell,SYMBOL,copy(value));
    return true;
}
static bool apply_change(V *s, V *e, V *value) {
    if (!value->domain) return true;
    V *target=copy(at(e,TARGET)), *ref=at(e,SELECTED);
    unsigned mode=(unsigned)number(at(e,ACTION));
    size_t before=COUNT(at(at(tissues(s),number(target)),MEMBERS));
    bool symbolic=at(at(tissues(s),number(target)),SYMBOL) && value->domain==CHAR_VALUE && !at(e,WRAP);
    bool ok=!ref && mode<=PUSH_FRONT && symbolic ? add_symbol(s,target,value,mode) :
        !ref && mode<=PUSH_FRONT ?
        import_graph(s,target,value,mode,(unsigned)number(at(e,WRAP))) :
        change_members(s,target,ref,mode);
    bool changed=before!=COUNT(at(at(tissues(s),number(target)),MEMBERS));
    V *links=at(at(s,PROGRAM_IMAGE),LINKS);
    for (size_t j=0; ok && changed && j<COUNT(links); ++j) {
        if (equal(at(VAL(links,j),SOURCE),target,false)) {
            ok=stimulate(s,target);
            break;
        }
    }
    drop(target);
    return ok;
}
/* A local replica shares the logical inlet, never the queued values. Prefer
   the shortest queue and rotate candidates with the same backlog. */
static V *receiver(V *s,V *owner,const V *port) {
    V *cells=at(s,INSTANCES), *group=at(owner,REPLICAS);
    if (!COUNT(group)) return owner;
    size_t start=number(at(owner,NEXT_REPLICA))%group->n, best=SIZE_MAX, chosen=0;
    V *winner=NULL;
    for (size_t i=0;i<group->n;++i) {
        size_t j=(start+i)%group->n;
        V *candidate=get(cells,VAL(group,j));
        if (!candidate || number(at(candidate,STATUS))==APOPTOSIS) continue;
        size_t depth=COUNT(get(at(candidate,INPUTS),port));
        if (depth<best) { best=depth; chosen=j; winner=candidate; }
    }
    if (winner) set(owner,NEXT_REPLICA,index_key((chosen+1)%group->n));
    return winner;
}
static void deliver_edge(V *s,V *edge,V *value,V *sample) {
    if (at(edge,TURN)) start_position(s,number(at(edge,TURN)),1,value);
    else {
        V *owner=get(at(s,INSTANCES),at(edge,TARGET));
        V *cell=receiver(s,owner,at(edge,INPUT));
        if (send_input(cell,at(edge,INPUT),value)) follow_sample(cell,at(edge,INPUT),sample);
    }
}
static int deliver(V *s) {
    V *routes=at(s,ROUTES);
    for (size_t i=0; i<routes->n; ++i) {
        V *e=VAL(routes,i), *from=sender(s,e);
        V *q=get(at(from,OUTPUTS),at(e,OUTPUT));
        if (at(e,ACTION)) continue;
        if (at(e,EXPORT_GRAPH)) {
            while (COUNT(q)) {
                if (!export_graph(s,at(e,TARGET))) return -1;
                drop(shift(q));
            }
            continue;
        }
        while (COUNT(q)) {
            V *flow=number(at(e,OUTPUT))==1 && at(e,OUTPUT)->domain==NUMBER ? at(from,FLOW_OUT) : NULL;
            V *sample=get(flow,KEY(q,0)), *saved=sample ? copy(sample) : NULL;
            if (sample) erase(flow,KEY(q,0));
            V *x=shift(q);
            deliver_edge(s,e,x,saved);
            for (size_t j=i+1; j<routes->n; ++j) {
                V *other=VAL(routes,j);
                if (equal(at(e,SOURCE),at(other,SOURCE),false) &&
                    equal(at(e,OUTPUT),at(other,OUTPUT),false))
                    deliver_edge(s,other,x,saved);
            }
            drop(saved); drop(x);
        }
    }
    /* A topology change invalidates route pointers. Commit one control
       message at a time, leaving later stimuli in their original FIFO. */
    for (size_t i=0; i<routes->n; ++i) {
        V *e=VAL(routes,i);
        if (!at(e,ACTION)) continue;
        V *q=get(at(sender(s,e),OUTPUTS),at(e,OUTPUT));
        if (!COUNT(q)) continue;
        if ((number(at(e,ACTION))<=PUSH_FRONT || at(at(tissues(s),number(at(e,TARGET))),SYMBOL)) && busy(s,at(e,TARGET),0)) continue;
        if (!apply_change(s,e,VAL(q,0))) return -1;
        drop(shift(q));
        return 1;
    }
    return 0;
}

typedef struct {
    V *s, *cell, *frame, *key, *code;
    Hooks hooks;
    const V *device_input;
} Context;
static void fault(Context *ctx, int why, uint64_t op) {
    V *item=map(OBJECT);
    set(item,1,index_key(why)); set(item,2,num(PRIMITIVE,op));
    set(item,3,copy(at(ctx->frame,CURSOR)));
    push_anomaly(ctx->code,item);
    if (ctx->hooks.alarm) ctx->hooks.alarm(ctx->cell,ctx->key,item,ctx->hooks.ctx);
}
static uint64_t opcode(const V *v) {
    return COUNT(v)==1 && KEY(v,0)->domain==PRIMITIVE ? number(KEY(v,0)) : 0;
}
static V *arguments(const V *v) { return COUNT(v)==1 ? VAL(v,0) : NULL; }
static V *eval(Context *ctx, const V *x);
static V *keys(Context *ctx, const V *args) {
    V *path=map(MAP);
    for (size_t i=0; i<COUNT(args); ++i) append(path,eval(ctx,VAL(args,i)));
    return path;
}
static V *lookup(V *v, const V *path) {
    for (size_t i=0; i<COUNT(path); ++i) {
        if (v && v->domain==FIFO_VALUE) return NULL;
        V *key=VAL(path,i), *item=v && v->domain==DATA_LIST && key->domain==NUMBER ?
            at(v,number(key)+1) : get(v,key);
        if (!item && v && v->domain==DATA_RECORD && key->domain==CHANNEL) {
            uint64_t k=number(key);
            const char *name=k==4 ? "code" : k>=65536 && k-65536<sizeof cell_fields/sizeof *cell_fields ?
                cell_fields[k-65536] : NULL;
            if (name) {
                V *field=blob(BRIDGE_TEXT,name,strlen(name));
                item=get(v,field); drop(field);
            }
        }
        if (!item && v && v->domain==DATA_RECORD && key->domain==STREAM_VALUE) {
            char *text=device_text(key);
            V *name=blob(BRIDGE_TEXT,text,strlen(text));
            item=get(v,name); free(text); drop(name);
        }
        v=item;
    }
    return v;
}
static V *area(Context *ctx, uint64_t id) {
    switch (id) {
        case KERNEL: return at(ctx->cell,KERNELS);
        case MEM: return at(ctx->cell,DREAM);
        case REG: return at(ctx->frame,REG);
        case SIGNAL: return at(ctx->cell,SIGNALS);
        case OUTPUT: return at(ctx->cell,LAST);
        default: return NULL;
    }
}
static bool pure_code(const V *code);
static void claim_position(Context *ctx,V *key,V *q) {
    set(ctx->frame,CONSUMED,index_key(1));
    if (at(ctx->cell,FITNESS_DATA) && COUNT(q) && VAL(q,0)->domain==NUMBER &&
        (COUNT(at(ctx->cell,KERNELS))!=1 || !pure_code(ctx->code))) {
        V *sample=map(MAP);
        set(sample,1,copy(VAL(q,0))); set(sample,4,copy(at(ctx->s,CLOCK)));
        set(ctx->cell,ASSESSMENT,sample);
    }
    V *incoming=get(at(ctx->cell,FLOW_IN),key);
    if (at(ctx->frame,TRANSIT) || incoming) {
        set(ctx->frame,TRANSIT,copy(get(incoming,KEY(q,0))));
        if (incoming) erase(incoming,KEY(q,0));
    }
    if (key->domain!=NUMBER || number(key)!=1 || !COUNT(q)) return;
    V *passages=at(ctx->cell,PASSAGES), *turn=get(passages,KEY(q,0));
    if (!turn) return;
    if (!at(ctx->frame,TURN)) set(ctx->frame,TURN,copy(turn));
    erase(passages,KEY(q,0));
}
/* Evaluate selectors and indices in the caller's frame. Only the chosen
   connector belongs to the peer. Neither lookup nor enumeration opens it. */
static V *port_owner(Context *ctx,const V **ref) {
    if (opcode(*ref)!=PORT_OF) return ctx->cell;
    V *args=arguments(*ref), *selector=at(args,1);
    *ref=at(args,2);
    if (!selector) return NULL;
    if (selector->domain==TISSUE_REF) return single_cell(ctx->s,selector);
    V *id=eval(ctx,selector);
    V *owner=id->domain==NUMBER ? get(at(ctx->s,INSTANCES),id) : NULL;
    drop(id);
    return owner;
}
static V *peer_address(Context *ctx,V *owner,int side,const V *key) {
    if (!owner || !key || number(at(owner,STATUS))==APOPTOSIS) return null_value();
    V *id=at(owner,ID), *routes=at(ctx->s,ROUTES);
    bool input=side==INPUT;
    for (size_t i=0; i<COUNT(routes); ++i) {
        V *e=VAL(routes,i);
        if (at(e,ACTION) || at(e,EXPORT_GRAPH)) continue;
        if (equal(at(e,input ? TARGET : SOURCE),id,false) &&
            equal(at(e,side),key,false))
            return num(CELL_REF,number(at(e,input ? SOURCE : TARGET)));
    }
    if (input && at(owner,REPLICA_OF)) {
        V *root=get(at(ctx->s,INSTANCES),at(owner,REPLICA_OF));
        if (root && !at(root,REPLICA_OF)) return peer_address(ctx,root,side,key);
    }
    if (key->domain==NUMBER && number(key)==1) {
        V *targets=at(owner,DESTINATIONS);
        if (!input && COUNT(targets)) return num(CELL_REF,number(KEY(targets,0)));
        V *cells=at(ctx->s,INSTANCES);
        if (input) for (size_t i=0; i<COUNT(cells); ++i)
            if (get(at(VAL(cells,i),DESTINATIONS),id)) return num(CELL_REF,number(KEY(cells,i)));
    }
    return null_value();
}
static void rewire(Context *ctx,const V *ref,const V *rhs) {
    V *s=ctx->s, *owner=port_owner(ctx,&ref), *routes=at(s,ROUTES);
    int side=(int)opcode(ref), other=side==INPUT ? OUTPUT : INPUT;
    if (!owner || (side!=INPUT && side!=OUTPUT) || COUNT(arguments(ref))!=1) {
        fault(ctx,BAD_ARGUMENT,ADDRESS_OF); return;
    }
    V *key=eval(ctx,at(arguments(ref),1));
    V *addr=eval(ctx,rhs);
    V *peer=addr->domain==CELL_REF ? at(at(s,INSTANCES),number(addr)) : NULL;
    if (number(at(owner,STATUS))==APOPTOSIS || number(at(peer,STATUS))==APOPTOSIS) goto done;
    if (addr->domain && !peer) { fault(ctx,BAD_ARGUMENT,ADDRESS_OF); goto done; }
    V *id=at(owner,ID), *next=map(MAP);
    queue(owner,side==INPUT ? INPUTS : OUTPUTS,key);
    if (!at(s,OVERRIDES)) set(s,OVERRIDES,map(MAP));
    V *saved=at(s,OVERRIDES);
    for (size_t i=0;i<COUNT(routes);++i) {
        V *e=VAL(routes,i);
        if (!touches(e,id,side,key)) { append(next,copy(e)); continue; }
        if (peer && equal(at(e,side==INPUT ? SOURCE : TARGET),at(peer,ID),false)) {
            drop(next); goto done;
        }
    }
    V *edge=map(OBJECT);
    set(edge,side==INPUT ? TARGET : SOURCE,copy(id)); set(edge,side,copy(key));
    if (!occupied(saved,id,side,key)) append(saved,copy(edge));
    if (peer) {
        V *pid=at(peer,ID), *ports=at(peer,other==OUTPUT ? OUTPUTS : INPUTS);
        V *free_key=NULL;
        for (size_t i=0;i<COUNT(ports);++i)
            if (!occupied(next,pid,other,KEY(ports,i))) { free_key=copy(KEY(ports,i)); break; }
        for (uint64_t n=1;!free_key;++n) if (!at(ports,n)) free_key=index_key(n);
        queue(peer,other==OUTPUT ? OUTPUTS : INPUTS,free_key);
        set(edge,other==OUTPUT ? SOURCE : TARGET,copy(pid)); set(edge,other,free_key);
        if (!occupied(saved,pid,other,free_key)) append(saved,copy(edge));
        set(edge,REWIRED,index_key(1)); append(next,edge);
    } else drop(edge);
    set(s,ROUTES,next);
done:
    drop(key); drop(addr);
}
/* A level stores a stable list of keys. TARGET is a live Dream path,
   MATERIAL is an owned projection, and a key-only book has neither. */
static V *book_data(Context *ctx,V *book) {
    V *path=at(book,TARGET);
    return path ? lookup(area(ctx,MEM),path) : at(book,MATERIAL);
}
static V *book_path(V *book) {
    V *path=at(book,TARGET), *key=at(at(book,MEMBERS),number(at(book,CURSOR)));
    if (!path || !key) return NULL;
    V *result=copy(path);
    append(result,copy(key));
    return result;
}
static V *book_item(Context *ctx,V *book,V *key) {
    if (!key) return NULL;
    return at(book,TARGET) || at(book,MATERIAL) ? get(book_data(ctx,book),key) : key;
}
static V *book_field(Context *ctx,uint64_t id) {
    V *book=at(ctx->frame,KEY_BOOK), *list=at(book,MEMBERS);
    uint64_t position=number(at(book,CURSOR));
    if (id==BOOK_COUNT) return index_key(COUNT(list));
    if (id==KEY_SET) {
        if (!book) return null_value();
        V *result=map(MAP);
        for (size_t i=0; i<COUNT(list); ++i) {
            V *k=VAL(list,i);
            put(result,copy(k),copy(book_item(ctx,book,k)));
        }
        return result;
    }
    V *key=at(list,position);
    if (!key) return null_value();
    if (id==BOOK_POSITION) return index_key(position);
    if (id==BOOK_KEY && at(book,TARGET)) {
        V *data=book_data(ctx,book);
        if (data && data->domain==DATA_LIST && number(key)) return index_key(number(key)-1);
    }
    return copy(id==BOOK_VALUE ? book_item(ctx,book,key) : key);
}
static V *local_bank(Context *ctx,const V **ref) {
    V *args=arguments(*ref);
    V *bank=get(area(ctx,MEM),at(args,1));
    *ref=at(args,2);
    return bank && bank->domain==FIFO_VALUE && bank->dict ? bank : NULL;
}
static V *fifo_image(const V *q) {
    V *rows=map(MAP);
    for (size_t i=0; i<COUNT(q); ++i) append(rows,copy(VAL(q,i)));
    return rows;
}
static V *channel_image(const V *channels) {
    V *result=map(MAP);
    for (size_t i=0; i<COUNT(channels); ++i)
        put(result,copy(KEY(channels,i)),fifo_image(VAL(channels,i)));
    return result;
}
/* The ordinal is the cursor before filtering. The prefix length at each
   boundary lets MIDDLE revisit a group after all its ties are resolved. */
typedef struct { V *key, *value; size_t ordinal; } BookRow;

static int compare_book_values(const V *x,const V *y) {
    if (!x || !x->domain || !y || !y->domain)
        return (!x || !x->domain) - (!y || !y->domain);
    V *less=numeric_op(LT,x,y,0);
    if (less->domain) {
        bool lt=number(less)!=0;
        drop(less);
        if (lt) return -1;
        V *greater=numeric_op(GT,x,y,0);
        int result=number(greater)!=0;
        drop(greater);
        return result;
    }
    drop(less);
    char *a=numeric_text(x), *b=numeric_text(y);
    int order=strcmp(a,b);
    free(a); free(b);
    return order;
}

static void sort_group(BookRow *rows,BookRow *scratch,size_t n,bool desc) {
    if (n<2) return;
    size_t mid=n/2, i=0, j=mid;
    sort_group(rows,scratch,mid,desc);
    sort_group(rows+mid,scratch,n-mid,desc);
    for (size_t k=0;k<n;++k) {
        bool left=j==n;
        if (i<mid && j<n) {
            int order=compare_book_values(rows[i].value,rows[j].value);
            left=desc ? order>=0 : order<=0;
        }
        scratch[k]=rows[left ? i++ : j++];
    }
    memcpy(rows,scratch,n*sizeof *rows);
}

static V *order_value(Context *ctx,const V *field) {
    uint64_t fn=opcode(field);
    if (fn!=ABS_VALUE && fn!=REAL_PART && fn!=IMAG_PART) return eval(ctx,field);
    V *arg=eval(ctx,at(arguments(field),1));
    if (!arg->domain) return arg;
    V *value=numeric_op(fn,arg,NULL,0);
    drop(arg);
    return value;
}
static bool valid_order(const V *terms) {
    if (!COUNT(terms) || terms->domain!=MAP) return false;
    for (size_t i=0;i<terms->n;++i) {
        V *term=VAL(terms,i), *field=at(term,1), *direction=at(term,2);
        if (COUNT(term)!=2 || term->domain!=MAP || !direction || direction->domain!=NUMBER ||
            number(direction)<1 || number(direction)>3) return false;
        uint64_t fn=opcode(field);
        if (fn==ABS_VALUE || fn==REAL_PART || fn==IMAG_PART || fn==DOMAIN) {
            if (COUNT(arguments(field))!=1) return false;
            field=at(arguments(field),1);
        }
        if (opcode(field)<BOOK_KEY || opcode(field)>BOOK_VALUE) return false;
    }
    return true;
}
static void order_keys(Context *ctx,V *book,V *list,const V *terms,BookRow *rows) {
    size_t n=list->n, levels=terms->n;
    if (n<2 || !levels) return;
    BookRow *scratch=allocate(n*sizeof *scratch);
    size_t *prefix=allocate(n*sizeof *prefix);
    for (size_t k=0;k<levels;++k) {
        V *term=VAL(terms,k);
        V *field=at(term,1);
        uint64_t direction=number(at(term,2));
        for (size_t i=0;i<n;++i) {
            set(book,CURSOR,index_key(rows[i].ordinal));
            rows[i].value=order_value(ctx,field);
        }
        for (size_t start=0,end;start<n;start=end) {
            end=start+1;
            while (end<n && prefix[end]==k) ++end;
            sort_group(rows+start,scratch,end-start,direction==2);
            for (size_t j=start+1;j<end;++j)
                if (!compare_book_values(rows[j-1].value,rows[j].value)) prefix[j]=k+1;
        }
        for (size_t i=0;i<n;++i) drop(rows[i].value);
    }
    for (size_t k=levels;k-- > 0;) {
        if (number(at(VAL(terms,k),2))!=3) continue;
        for (size_t start=0,end;start<n;start=end) {
            end=start+1;
            while (end<n && prefix[end]>=k) ++end;
            size_t len=end-start, mid=(len-1)/2;
            for (size_t i=0;i<len;++i) {
                size_t d=(i+1)/2;
                size_t index=(i%2==len%2) ? mid-d : mid+d;
                scratch[i]=rows[start+index];
            }
            memcpy(rows+start,scratch,len*sizeof *rows);
        }
    }
    for (size_t i=0;i<n;++i) VAL(list,i)=rows[i].key;
    free(prefix); free(scratch);
}
static void load_level(Context *ctx,V *book,V *data,bool positions) {
    V *list=map(MAP);
    for (size_t i=0; i<COUNT(data); ++i)
        append(list,positions ? index_key(i+1) : copy(KEY(data,i)));
    set(book,MEMBERS,list);
    set(book,CURSOR,index_key(1));
    set(ctx->frame,KEY_BOOK,book);
}
static void open_book(Context *ctx,const V *args,bool keys_only) {
    const V *ref=at(args,1), *terms=at(args,3);
    if (COUNT(args)>3 || (terms && !valid_order(terms))) {
        fault(ctx,BAD_ARGUMENT,keys_only ? OPEN_KEYS : OPEN_BOOK); return;
    }
    V *book=map(OBJECT), *data=NULL;
    bool positions=false;
    if (opcode(ref)==MEM || opcode(ref)==BOOK_VALUE) {
        V *path=opcode(ref)==MEM ? keys(ctx,arguments(ref)) : book_path(at(ctx->frame,KEY_BOOK));
        if (path) {
            data=lookup(area(ctx,MEM),path);
            if (data && data->domain==FIFO_VALUE) {
                drop(path); data=at(data,INPUTS);
                if (!keys_only) { data=channel_image(data); set(book,MATERIAL,data); }
            } else if (!keys_only) set(book,TARGET,path); else drop(path);
        } else {
            data=book_field(ctx,BOOK_VALUE);
            set(book,MATERIAL,data);
        }
    } else {
        bool local=opcode(ref)==LOCAL_PORT;
        V *owner=local ? local_bank(ctx,&ref) : port_owner(ctx,&ref);
        V *channels=at(owner,local || opcode(ref)==INPUT ? INPUTS : OUTPUTS);
        if (COUNT(arguments(ref))) {
            V *key=eval(ctx,at(arguments(ref),1));
            V *q=get(channels,key);
            drop(key);
            positions=true;
            data=keys_only ? q : fifo_image(q);
        } else data=keys_only ? channels : channel_image(channels);
        if (!keys_only) set(book,MATERIAL,data);
    }
    load_level(ctx,book,data,positions);
    if (keys_only && at(book,MATERIAL)) {
        V *key=index_key(MATERIAL); erase(book,key); drop(key);
    }
    V *all=at(book,MEMBERS), *selected=map(MAP), *filter=at(args,2);
    BookRow *rows=terms ? allocate(all->n*sizeof *rows) : NULL;
    for (size_t i=0; i<all->n; ++i) {
        set(book,CURSOR,index_key(i+1));
        V *match=filter && filter->domain ? eval(ctx,filter) : NULL;
        if (!match || number(match)) {
            V *key=copy(VAL(all,i));
            if (rows) rows[selected->n]=(BookRow){key,NULL,i+1};
            append(selected,key);
        }
        drop(match);
    }
    if (rows) order_keys(ctx,book,selected,terms,rows);
    free(rows);
    set(book,MEMBERS,selected);
    set(book,CURSOR,index_key(1));
}
static void move_key(Context *ctx,uint64_t move) {
    V *book=at(ctx->frame,KEY_BOOK);
    if (!book) return;
    if (move==6) {
        if (at(book,PARENT)) set(ctx->frame,KEY_BOOK,copy(at(book,PARENT)));
        return;
    }
    uint64_t n=COUNT(at(book,MEMBERS)), pos=number(at(book,CURSOR));
    if (move==5 && pos && pos<=n && (at(book,TARGET) || at(book,MATERIAL))) {
        V *child=map(OBJECT), *path=book_path(book);
        set(child,PARENT,copy(book));
        if (path) set(child,TARGET,path);
        else set(child,MATERIAL,book_field(ctx,BOOK_VALUE));
        load_level(ctx,child,book_data(ctx,child),false);
        return;
    }
    if (move==1) pos=1;
    else if (move==2) pos=n;
    else if (move==3 && pos<=n) ++pos;
    else if (move==4 && pos) --pos;
    set(book,CURSOR,index_key(pos));
}
static void clear_book(V *frame) {
    if (!at(frame,KEY_BOOK)) return;
    V *key=index_key(KEY_BOOK); erase(frame,key); drop(key);
}
/* Resolve the key in the caller, without reading or copying the target code. */
static V *kernel_frame(Context *ctx,const V *ref) {
    if (opcode(ref)!=KERNEL || COUNT(arguments(ref))!=1) return NULL;
    V *key=eval(ctx,at(arguments(ref),1));
    V *target=get(at(ctx->cell,FRAME),key);
    drop(key);
    return target;
}
static V *eval(Context *ctx, const V *x) {
    if (!x || x->domain!=REFERENCE) return copy(x);
    uint64_t id=opcode(x);
    V *a=arguments(x), *c=ctx->cell, *v=NULL;
    if (id>=BOOK_KEY && id<=KEY_SET) {
        v=book_field(ctx,id);
        if (!COUNT(a)) return v;
        V *path=keys(ctx,a), *field=copy(lookup(v,path));
        drop(path); drop(v); return field;
    }
    if (id==TO_FIFO || id==TO_DREAM) {
        V *source=eval(ctx,at(a,1));
        if (id==TO_DREAM) {
            if (source->domain==FIFO_VALUE) v=channel_image(at(source,INPUTS));
            else if (source->dict) return source;
            else v=map(MAP);
        } else {
            if (source->domain==FIFO_VALUE) return source;
            v=map(FIFO_VALUE);
            set(v,INPUTS,map(MAP)); set(v,LAST,map(MAP)); set(v,SIGNALS,map(MAP));
            bool nested=false;
            for (size_t i=0;i<COUNT(source);++i) if (VAL(source,i)->domain==MAP) nested=true;
            if (!nested && COUNT(source)) {
                set(at(v,INPUTS),1,fifo_image(source));
                set(at(v,LAST),1,copy(VAL(source,source->n-1)));
            }
            for (size_t i=0;nested && i<COUNT(source);++i) {
                V *key=KEY(source,i), *row=VAL(source,i);
                V *q=row->domain==MAP ? fifo_image(row) : map(MAP);
                if (row->domain!=MAP) append(q,copy(row));
                put(at(v,INPUTS),copy(key),q);
                if (q->n) put(at(v,LAST),copy(key),copy(VAL(q,q->n-1)));
            }
        }
        drop(source); return v;
    }
    if (id==LOCAL_PORT) {
        V *bank=local_bank(ctx,&x);
        if (!bank) return null_value();
        V *path=keys(ctx,arguments(x)), *key=at(path,1);
        if (opcode(x)==INPUT) {
            v=shift(queue(bank,INPUTS,key));
            put(at(bank,SIGNALS),copy(key),copy(v));
        } else v=copy(get(at(bank,opcode(x)==OUTPUT ? LAST : SIGNALS),key));
        for (size_t i=1; i<COUNT(path); ++i) {
            V *part=copy(get(v,VAL(path,i))); drop(v); v=part;
        }
        drop(path); return v;
    }
    if (id==ADDRESS_OF || id==AVAILABLE) {
        const V *ref=at(a,1);
        if (!ref && id==ADDRESS_OF) return num(CELL_REF,number(at(c,ID)));
        bool local=opcode(ref)==LOCAL_PORT;
        V *owner=local ? local_bank(ctx,&ref) : port_owner(ctx,&ref);
        int side=(int)opcode(ref);
        V *key=eval(ctx,at(arguments(ref),1));
        if (id==ADDRESS_OF) v=local ? null_value() : peer_address(ctx,owner,side,key);
        else {
            V *q=get(at(owner,local || side==INPUT ? INPUTS : OUTPUTS),key);
            v=index_key(COUNT(q));
        }
        drop(key); return v;
    }
    if (id==PORT_OF) {
        c=port_owner(ctx,&x);
        if (!c) return null_value();
        id=opcode(x); a=arguments(x);
        if (id!=INPUT && id!=OUTPUT) return null_value();
    }
    if (id==CELL_VALUE) {
        V *ref=num(CELL_REF,number(at(c,ID)));
        V *packet=pack_graph(ctx->s,ref,false);
        drop(ref);
        return packet ? packet : null_value();
    }
    if (id==TIME_NOW) {
        V *fixed=at(ctx->s,TRACE_TIME);
        V *t=fixed ? copy(fixed) : clock_now(), *path=keys(ctx,a);
        v=copy(lookup(t,path)); drop(path); drop(t); return v;
    }
    if (id==RNA_VALUE) {
        V *tag=blob(BRIDGE_TEXT,"RNA",3);
        if (!COUNT(a)) return tag;
        v=map(MAP);
        put(v,num(CHANNEL,65552),tag); put(v,num(CHANNEL,65553),index_key(1));
        put(v,num(CHANNEL,4),eval(ctx,at(a,1))); return v;
    }
    if (id==MACHINE_NAME || id==MACHINE_VERSION)
        return copy(at(ctx->s,id==MACHINE_NAME ? HOST_NAME : HOST_VERSION));
    if (id==KERNELID) return copy(ctx->key);
    if (id==AGE_OF) return num(DURATION,number(at(c,AGE)));
    if (id==STATE || id==PREV_STATE || id==NEXT_STATE) {
        V *owner=COUNT(a) ? kernel_frame(ctx,at(a,1)) : c;
        if (!owner) return null_value();
        if (id==NEXT_STATE) {
            if (owner==c) return copy(at(c,PROPOSED));
            return index_key(number(at(owner,STATUS))==RUNNING ? ASLEEP : RUNNING);
        }
        return copy(at(owner,id==STATE ? STATUS : PRIOR_STATUS));
    }
    if (id==CELLID || id==PARENTID) return copy(at(c,id==CELLID ? ID : PARENT));
    if (id==CAST) {
        V *left=eval(ctx,at(a,2));
        V *right=at(a,3) ? eval(ctx,at(a,3)) : NULL;
        if (number(at(a,1))==DECIMAL_VALUE && left->domain==STREAM_VALUE) {
            char *text=device_text(left);
            V *x=numeric_literal(text); free(text);
            v=numeric_op(CAST,x ? x : left,right,DECIMAL_VALUE);
            drop(x);
        } else v=numeric_op(CAST,left,right,(int)number(at(a,1)));
        drop(left); drop(right); return v;
    }
    if (id==ANOMALY || id==DOMAIN || id==SIZE_OF) {
        V *arg=eval(ctx,at(a,1));
        if (id==ANOMALY) {
            V *entry=arg->anomaly;
            for (size_t i=1; i<COUNT(a); ++i) {
                V *k=eval(ctx,VAL(a,i)); entry=get(entry,k); drop(k);
            }
            v=copy(entry);
        } else if (id==DOMAIN && is_time(arg)) v=machine_string("TIME");
        else if (id==DOMAIN) v=(!arg->domain || arg->domain==NUMBER) ? null_value() : num(DOMAIN_ID,arg->domain);
        else {
            Buffer b={0}; encode(arg,false,&b); v=index_key(b.len); free(b.data);
        }
        drop(arg); return v;
    }
    if (id==EXISTS) {
        V *ref=at(a,1), *path=keys(ctx,arguments(ref));
        V *root=area(ctx,opcode(ref));
        if (opcode(ref)==BOOK_VALUE) {
            /* Follow the live key. A stored NIL exists until DELETE. */
            V *book=at(ctx->frame,KEY_BOOK);
            V *key=at(at(book,MEMBERS),number(at(book,CURSOR)));
            root=key && at(book,TARGET) ? book_item(ctx,book,key) : NULL;
        }
        v=num(BOOL_VALUE,lookup(root,path)!=NULL);
        drop(path); return v;
    }
    if (id>=EQ && id<=OR_OP) {
        V *left=eval(ctx,at(a,1)), *right=eval(ctx,at(a,2));
        if ((id==EQ || id==NE) && ((left->domain==CHAR_VALUE && right->domain==STREAM_VALUE) ||
                                    (right->domain==CHAR_VALUE && left->domain==STREAM_VALUE))) {
            V *str=left->domain==STREAM_VALUE ? left : right;
            bool same=COUNT(str)==1 && equal(VAL(str,0),str==left ? right : left,false);
            v=num(BOOL_VALUE,id==EQ ? same : !same);
        } else if (id<=LE) v=numeric_op(id,left,right,0);
        else {
            bool l=number(left)!=0,r=number(right)!=0;
            v=num(BOOL_VALUE,id==AND_OP ? (l && r) : (l || r));
            inherit(v,left); inherit(v,right);
        }
        drop(left); drop(right); return v;
    }
    if (!area(ctx,id) && id!=INPUT) { fault(ctx,UNKNOWN_OP,id); return null_value(); }
    V *path=keys(ctx,a);
    if (id==INPUT) {
        V *k=at(path,1);
        if (!k) { drop(path); return null_value(); }
        V *q=queue(c,INPUTS,k);
        bool received=COUNT(q)>0;
        if (received && c==ctx->cell) claim_position(ctx,k,q);
        v=shift(q);
        put(at(c,SIGNALS),copy(k),copy(v));
        if (received && ctx->device_input==x && ctx->hooks.output)
            ctx->hooks.output(c,k,v,ctx->hooks.ctx);
        if (path->n>1) {
            V *item=v;
            for (size_t j=1; j<path->n; ++j) item=get(item,VAL(path,j));
            V *field=copy(item); drop(v); v=field;
        }
    } else v=copy(lookup(id==OUTPUT ? at(c,LAST) : area(ctx,id),path));
    drop(path);
    return v;
}
static bool anomalous(const V *v) {
    if (!v) return false;
    if (v->anomaly) return true;
    for (size_t i=0; i<COUNT(v); ++i)
        if (anomalous(KEY(v,i)) || anomalous(VAL(v,i))) return true;
    return false;
}
double confidence(const V *episode) {
    uint64_t total=number(at(episode,1)), suspect=number(at(episode,2));
    return total ? 1.0 - 0.75 * ((double)suspect / (double)total) : 0;
}
static void observe(V *owner, const V *key, bool suspect) {
    V *row=get(owner,key);
    if (!row) { row=map(MAP); put(owner,copy(key),row); }
    set(row,1,index_key(number(at(row,1))+1));
    if (suspect) set(row,2,index_key(number(at(row,2))+1));
}
/* Rank observations separately from the mutable, program-visible Dream.
   A suspect sample contributes one quarter of a verified sample. */
static void record_sample(V *memory, const V *key, const V *inputs,
                          const V *output, bool suspect) {
    observe(memory,key,suspect);
    V *row=get(memory,key);
    if (!at(row,3)) set(row,3,map(MAP));
    V *contexts=at(row,3);
    if (!get(contexts,inputs)) put(contexts,copy(inputs),map(MAP));
    V *context=get(contexts,inputs);
    if (!at(context,1)) set(context,1,map(MAP));
    V *responses=at(context,1);
    observe(responses,output,suspect);
    double best=-1;
    for (size_t i=0; i<COUNT(responses); ++i) {
        V *sample=VAL(responses,i);
        double weight=confidence(sample)*(double)number(at(sample,1));
        if (weight>best) {
            best=weight;
            set(context,2,index_key(i+1));
        }
    }
}
const V *preferred(const V *memory, const V *key, const V *inputs) {
    V *context=get(at(get(memory,key),3),inputs);
    V *responses=at(context,1);
    uint64_t ordinal=number(at(context,2));
    return ordinal && ordinal<=COUNT(responses) ? KEY(responses,ordinal-1) : NULL;
}
static void advance_samples(Context *ctx,V *port,V *value);
static void publish_value(Context *ctx, V *port, V *value) {
    V *c=ctx->cell;
    queue(c,OUTPUTS,port);
    V *turn=at(ctx->frame,TURN);
    bool observed=false;
    if (port->domain==NUMBER && number(port)==1) {
        V *channels=get(at(ctx->s,WATCHES),at(c,ID));
        observed=COUNT(channels)>0;
        for (size_t j=0; j<COUNT(channels); ++j) enqueue(VAL(channels,j),value);
    }
    if (turn && port->domain==NUMBER && number(port)==1) {
        V *track=at(at(ctx->s,TRACKS),number(at(turn,LISTEN_SCOPE)));
        V *targets=at(track,TARGET), *cells=at(ctx->s,INSTANCES);
        for (size_t j=0; j<COUNT(targets); ++j)
            send_input(get(cells,VAL(targets,j)),port,value);
        if (!at(turn,EMITTED)) set(turn,EMITTED,map(MAP));
        append(at(turn,EMITTED),copy(value));
    } else {
        /* Observation drains its own copy. Preserve any ordinary route. */
        V *routes=at(ctx->s,ROUTES);
        V *destinations=port->domain==NUMBER && number(port)==1 ? at(c,DESTINATIONS) : NULL;
        for (size_t j=0; j<COUNT(destinations); ++j)
            send_input(get(at(ctx->s,INSTANCES),KEY(destinations,j)),port,value);
        bool ordinary=!observed && !COUNT(destinations);
        for (size_t j=0; !ordinary && j<COUNT(routes); ++j) {
            V *edge=VAL(routes,j);
            ordinary=equal(at(edge,SOURCE),at(c,ID),false) && equal(at(edge,OUTPUT),port,false);
        }
        if (ordinary) enqueue(queue(c,OUTPUTS,port),value);
    }
    put(at(c,LAST),copy(port),copy(value));
    advance_samples(ctx,port,value);
    V *inputs=at(c,SIGNALS);
    bool suspect=anomalous(value) || anomalous(inputs) || anomalous(ctx->code);
    /* A CELL image already contains past experiences. Relearning the whole
       snapshot on each export would recursively embed all older images. */
    if (!number(at(at(ctx->frame,LEARNING),3)) && (value->domain!=CODE || !number(at(value,FORMAT))))
        record_sample(at(c,EXPERIENCES),port,inputs,value,suspect);
    observe(at(ctx->s,ORGANISM_MEMORY),at(c,ID),suspect);
    V *ts=tissues(ctx->s);
    for (size_t i=0; i<COUNT(ts); ++i) {
        V *members=at(VAL(ts,i),MEMBERS);
        for (size_t j=0; j<COUNT(members); ++j)
            if (VAL(members,j)->domain==CELL_REF && number(VAL(members,j))==number(at(c,ID))) {
                observe(get(at(ctx->s,TISSUE_MEMORY),KEY(ts,i)),at(c,ID),suspect);
                break;
            }
    }
    if (ctx->hooks.output && !at(c,ENDPOINT))
        ctx->hooks.output(c,port,value,ctx->hooks.ctx);
}
/* Numeric faults carry local origin and a snapshot-stable event number. */
static void numeric_origin(Context *ctx, V *value) {
    V *stack=value ? value->anomaly : NULL;
    if (!COUNT(stack)) return;
    V *record=VAL(stack,0), *event=num(CHANNEL,8);
    if (record->domain!=OBJECT || !at(record,2) || get(record,event)) { drop(event); return; }
    uint64_t serial=number(at(ctx->s,EVENT_COUNT))+1;
    set(ctx->s,EVENT_COUNT,index_key(serial));
    put(record,event,index_key(serial));
    put(record,num(CHANNEL,6),copy(at(ctx->cell,ID)));
    put(record,num(CHANNEL,7),copy(ctx->key));
}
/* Symbol cells carry their incoming prefix to the next occurrence. The
   partial value is visible in the ordinary SIGNAL and last OUTPUT. */
static void publish(Context *ctx,V *port,V *value) {
    V *cell=ctx->cell;
    if (!at(cell,SYMBOL) || value->domain!=CHAR_VALUE) {
        publish_value(ctx,port,value); return;
    }
    V *input=at(at(cell,SIGNALS),1);
    char *left=input && input->domain ? numeric_text(input) : NULL;
    char *right=numeric_text(value);
    size_t n=left ? strlen(left) : 0, m=strlen(right);
    unsigned char *data=allocate(n+m+1);
    if (n) memcpy(data,left,n);
    memcpy(data+n,right,m);
    V *text=blob(BRIDGE_TEXT,data,n+m);
    inherit(text,input); inherit(text,value);
    publish_value(ctx,port,text);
    drop(text); free(left); free(right); free(data);
}
#include "dream.inc"
#include "sequence-dream.inc"
static void write_to(Context *ctx, uint64_t dest, V *path, V *value, uint64_t mode) {
    numeric_origin(ctx,value);
    V *root=area(ctx,dest), *last=at(path,path->n);
    if (!root || !last || (dest!=MEM && dest!=OUTPUT && dest!=REG && dest!=KERNEL)) {
        fault(ctx,BAD_ARGUMENT,dest); return;
    }
    if (mode==CLEAR_ANOMALY) {
        V *stored=lookup(root,path);
        if (stored) { drop(stored->anomaly); stored->anomaly=NULL; }
        return;
    }
    if (dest==OUTPUT) {
        bool learning=at(at(ctx->frame,LEARNING),1)!=NULL;
        if (!finish_sample(ctx,last,value)) publish(ctx,last,value);
        if (learning) set(ctx->frame,LEARNING,index_key(0));
        return;
    }
    if (dest==KERNEL) {
        if (path->n!=1 || !valid_kernel(value,ctx->cell)) {
            fault(ctx,BAD_ARGUMENT,dest); return;
        }
        V *mutation=map(OBJECT);
        set(mutation,ID,copy(at(ctx->cell,ID)));
        set(mutation,AGE,copy(at(ctx->cell,AGE)));
        set(mutation,ORDINAL,copy(last));
        set(mutation,KERNELS,copy(value));
        append(at(ctx->cell,ANCESTRY),mutation);
        put(root,copy(last),copy(value));
        put(at(ctx->cell,FRAME),copy(last),frame());
        return;
    }
    for (size_t i=0; i+1<path->n; ++i) {
        V *k=VAL(path,i);
        bool list=root->domain==DATA_LIST;
        if (list && (k->domain!=NUMBER || number(k)>root->n)) return;
        V *child=list ? at(root,number(k)+1) : get(root,k);
        if (child && child->domain==FIFO_VALUE) return;
        if (!child || !child->dict) {
            if (mode==DELETE_KEY) return;
            child=map(MAP); put(root,list ? index_key(number(k)+1) : copy(k),child);
        }
        root=child;
    }
    if (root->domain==DATA_LIST && last->domain==NUMBER && number(last)<=root->n) {
        size_t pos=(size_t)number(last);
        if (mode!=DELETE_KEY) set(root,pos+1,copy(value));
        else if (pos<root->n) {
            erase(root,KEY(root,pos));
            for (size_t j=pos;j<root->n;j++) {
                drop(KEY(root,j)); KEY(root,j)=index_key(j+1);
            }
        }
    }
    else if (mode==DELETE_KEY) erase(root,last);
    else put(root,copy(last),copy(value));
}
static void merge_tree(V *root, V *dest, const V *src) {
    for (size_t i=0; i<COUNT(src); ++i) {
        V *key=KEY(src,i), *value=VAL(src,i), *old=get(dest,key);
        if (!old) put(dest,copy(key),copy(value));
        else if (value->dict && old->dict) merge_tree(root,old,value);
        else if (value->dict) {
            V *entry=map(OBJECT);
            put(entry,num(CHANNEL,3),copy(old));
            push_anomaly(root,entry);
            put(dest,copy(key),copy(value));
        }
    }
}
/* Interrupting a cycle discards only private execution state. An ordinary
   end-of-cycle SLEEP may still have deliveries waiting for a later cycle. */
static void reset_cycle(V *s,V *f,bool interrupt) {
    advance_position(s,f);
    clear_book(f);
    set(f,CURSOR,index_key(0));
    set(f,READY,index_key(0));
    set(f,REG,map(MAP));
    set(f,ORDINAL,index_key(0));
    set(f,LOOPS,map(MAP));
    set(f,LEARNING,index_key(0));
    if (interrupt) {
        set(f,CONSUMED,index_key(0));
        set(f,ARRIVALS,map(MAP));
    }
}
static void request_state(V *c,unsigned state,bool automatic) {
    if (automatic && at(at(c,DISABLED),state)) return;
    if (!at(c,REQUESTS)) set(c,REQUESTS,map(MAP));
    V *requests=at(c,REQUESTS);
    if (!automatic || !at(requests,state)) set(requests,state,index_key(!automatic));
}
static void execute(Context *ctx, const V *ins) {
    uint64_t id=opcode(ins);
    V *args=arguments(ins), *a=at(args,1), *b=at(args,2), *d=at(args,3);
    V *f=ctx->frame;
    switch (id) {
        case OPEN_KEYS: case OPEN_BOOK: open_book(ctx,args,id==OPEN_KEYS); return;
        case MOVE_KEY: move_key(ctx,number(a)); return;
        case OBSERVE: {
            V *scope=at(at(f,TURN),LISTEN_SCOPE);
            if (!scope) scope=at(ctx->cell,LISTEN_SCOPE);
            V *q=channel_for(ctx->s,a,scope,false);
            if (!q) { fault(ctx,BAD_ARGUMENT,id); return; }
            while (COUNT(q)) {
                V *event=shift(q);
                bool matched=equal(event,b,false);
                if (!matched && event->domain!=BRIDGE_TEXT && b && b->domain!=BRIDGE_TEXT) {
                    V *comparison=numeric_op(EQ,event,b,0);
                    matched=number(comparison)!=0;
                    drop(comparison);
                }
                drop(event);
                if (matched) {
                    V *out=eval(ctx,d), *port=index_key(1);
                    publish(ctx,port,out); drop(port); drop(out); return;
                }
            }
            transition(f,WAITING);
            set(f,CURSOR,index_key(number(at(f,CURSOR))-1));
            return;
        }
        case SLEEP: case WAKE: {
            V *target=a ? kernel_frame(ctx,a) : id==SLEEP ? f : NULL;
            if (!target) { fault(ctx,BAD_ARGUMENT,id); return; }
            uint64_t status=number(at(target,STATUS));
            if (id==WAKE && status!=ASLEEP && status!=WAITING) return;
            reset_cycle(ctx->s,target,a!=NULL);
            transition(target,id==SLEEP ? ASLEEP : RUNNING);
            return;
        }
        case VETO:
            if (!a || a->domain!=NUMBER || !number(a) || number(a)>WAITING) { fault(ctx,BAD_ARGUMENT,id); return; }
            if (!at(ctx->cell,DISABLED)) set(ctx->cell,DISABLED,map(MAP));
            set(at(ctx->cell,DISABLED),number(a),index_key(1)); return;
        case REQUEST:
            if (!a || a->domain!=NUMBER || (number(a)!=FITNESS && number(a)!=APOPTOSIS)) {
                fault(ctx,BAD_ARGUMENT,id); return;
            }
            request_state(ctx->cell,(unsigned)number(a),false); return;
        case CLONE: {
            /* Resolve once, after the guard. NULL from a read is not CLONE;. */
            V *dest=a ? eval(ctx,a) : null_value();
            if (a && (!dest || !dest->domain || (dest->domain==STREAM_VALUE && !COUNT(dest)))) {
                drop(dest); fault(ctx,BAD_ARGUMENT,id); return;
            }
            if (!at(ctx->cell,CLONE_TO)) set(ctx->cell,CLONE_TO,map(MAP));
            put(at(ctx->cell,CLONE_TO),dest,index_key(1));
            request_state(ctx->cell,CLONING,false); return;
        }
        case DELAY: {
            V *delay=eval(ctx,a);
            set(f,READY,index_key(number(at(ctx->s,CLOCK))+number(delay)));
            drop(delay); return;
        }
        case WAIT: case IF: {
            V *cond=eval(ctx,a);
            bool ok=number(cond)!=0;
            drop(cond);
            if (id==IF && ok) execute(ctx,b);
            if (id==WAIT && !ok) {
                transition(f,WAITING);
                set(f,CURSOR,index_key(number(at(f,CURSOR))-1));
            }
            return;
        }
        case SWAP: case MERGE: {
            if (opcode(a)!=MEM || opcode(b)!=MEM) { fault(ctx,BAD_ARGUMENT,id); return; }
            V *p=keys(ctx,arguments(a)), *q=keys(ctx,arguments(b));
            V *l=lookup(at(ctx->cell,DREAM),p), *r=lookup(at(ctx->cell,DREAM),q);
            V *x=copy(l), *y=copy(r);
            if (id==SWAP) {
                bool had_l=l!=NULL, had_r=r!=NULL;
                write_to(ctx,MEM,p,y,had_r ? SET : DELETE_KEY);
                write_to(ctx,MEM,q,x,had_l ? SET : DELETE_KEY);
            } else if (!l) write_to(ctx,MEM,p,y,SET);
            else if (l->dict) merge_tree(l,l,y);
            drop(x); drop(y); drop(p); drop(q); return;
        }
        case READ_REG: {
            if (opcode(a)==INPUT && !COUNT(arguments(a))) {
                V *ports=at(ctx->cell,INPUTS), *key=index_key(1);
                for (size_t i=0; i<COUNT(ports); ++i) {
                    if (COUNT(VAL(ports,i))) {
                        drop(key);
                        key=copy(KEY(ports,i));
                        break;
                    }
                }
                V *q=queue(ctx->cell,INPUTS,key);
                if (COUNT(q)) claim_position(ctx,key,q);
                V *value=shift(q);
                put(at(ctx->cell,SIGNALS),key,copy(value));
                put(at(f,REG),copy(b),value);
                if (number(at(f,LEARNING))) begin_sample(ctx,value);
            } else put(at(f,REG),copy(b),eval(ctx,a));
            return;
        }
        case CONSUME:
            if (at(ctx->cell,ENDPOINT) && !device_source(ctx->cell)) ctx->device_input=a;
            drop(eval(ctx,a));
            ctx->device_input=NULL;
            return;
        case WRITE_DREAM: {
            V *dream=at(ctx->cell,DREAM);
            V *current=a ? eval(ctx,a) : at(dream,0) ? copy(at(dream,0)) : index_key(0);
            if (!a) set(dream,0,calc(ADD,copy(current),index_key(1)));
            set(at(ctx->cell,SIGNALS),1,current);
            return;
        }
        case ADD_REGISTER:
            put(at(f,REG),copy(a),index_key(0));
            return;
        case ASSIGN_REG: put(at(f,REG),copy(a),eval(ctx,b)); return;
        case MULTIPLY_REG:
            put(at(f,REG),copy(a),numeric_op(MUL,get(at(f,REG),a),get(at(f,REG),b),0));
            return;
        case FOR_REG: {
            V *start=d ? eval(ctx,b) : index_key(0), *end=eval(ctx,d ? d : b);
            V *skip=numeric_op(GT,start,end,0);
            put(at(f,REG),copy(a),start);
            if (!end->domain || number(skip)) {
                size_t pc=number(at(f,CURSOR)),depth=1;
                while (pc<ctx->code->n && depth) {
                    uint64_t kind=opcode(VAL(ctx->code,pc)); ++pc;
                    if (kind==FOR_REG) ++depth;
                    if (kind==NEXT_REG) --depth;
                }
                set(f,CURSOR,index_key(pc)); drop(end);
            } else {
                if (!at(f,LOOPS)) set(f,LOOPS,map(MAP));
                V *loop=map(MAP);
                set(loop,1,copy(at(f,CURSOR))); set(loop,2,end);
                put(at(f,LOOPS),copy(a),loop);
            }
            drop(skip); return;
        }
        case NEXT_REG: {
            V *loop=get(at(f,LOOPS),a);
            if (!loop) { fault(ctx,BAD_ARGUMENT,id); return; }
            V *next=calc(ADD,copy(get(at(f,REG),a)),index_key(1));
            V *more=numeric_op(LE,next,at(loop,2),0);
            put(at(f,REG),copy(a),next);
            if (number(more)) set(f,CURSOR,copy(at(loop,1)));
            else erase(at(f,LOOPS),a);
            drop(more); return;
        }
        case LEARN:
            /* Legacy ADD DREAM starts a sample only with a real FIFO entry. */
            if (at(ctx->cell,INPUTS)->n && !pending(ctx->cell)) {
                transition(f,ASLEEP); set(f,CURSOR,index_key(0));
            } else set(f,LEARNING,index_key(1));
            return;
        case EQ: case NE: case GT: case GE: case LT: case LE:
        case BIT_AND: case BIT_OR: case BIT_XOR: case SHL: case SHR: case ROR:
        case NEG: case INVERT: case ABS_VALUE: case REAL_PART: case IMAG_PART: case CONJ:
        case CONCAT_TEXT:
        case SET: case ADD: case SUB: case MUL: case DIV: case MOD: case ROL:
        case CLEAR_ANOMALY: case DELETE_KEY: case CLEAR_KEY: {
            uint64_t dest=opcode(a);
            if (dest==ADDRESS_OF && id==SET) { rewire(ctx,at(arguments(a),1),b); return; }
            if (dest==LOCAL_PORT && id==SET) {
                const V *ref=a;
                V *bank=local_bank(ctx,&ref), *key=eval(ctx,at(arguments(ref),1)), *data=eval(ctx,b);
                if (bank && opcode(ref)==OUTPUT) {
                    enqueue(queue(bank,INPUTS,key),data);
                    put(at(bank,LAST),copy(key),copy(data));
                }
                drop(key); drop(data); return;
            }
            V *path=keys(ctx,arguments(a)), *value=NULL;
            if (dest==BOOK_VALUE) {
                V *base=book_path(at(f,KEY_BOOK));
                if (!base) { drop(path); return; }
                for (size_t i=0;i<COUNT(path);++i) append(base,copy(VAL(path,i)));
                drop(path); path=base; dest=MEM;
            }
            if (id==CONCAT_TEXT) {
                V *x=eval(ctx,b), *y=eval(ctx,d);
                char *l=device_text(x), *r=device_text(y);
                char *joined=allocate(strlen(l)+strlen(r)+1);
                strcpy(joined,l); strcat(joined,r);
                value=machine_string(joined);
                if (!value) value=null_value();
                inherit(value,x); inherit(value,y);
                free(joined); free(l); free(r); drop(x); drop(y);
            } else if (id==SET) value=eval(ctx,b);
            else if (id!=CLEAR_ANOMALY && id!=DELETE_KEY && id!=CLEAR_KEY) {
                bool unary=id>=NEG && id<=CONJ;
                V *left=(unary ? b : d) ? eval(ctx,b) : copy(lookup(area(ctx,dest),path));
                V *right=unary ? NULL : eval(ctx,d ? d : b);
                if (right && !right->domain && !(id>=EQ && id<=LE)) {
                    drop(left); drop(right); drop(path); return;
                }
                if (id==SUB && is_time(left) && is_time(right))
                    value=calc(SUB,instant(left),instant(right));
                else value=numeric_op(id,left,right,0);
                drop(left); drop(right);
            }
            write_to(ctx,dest,path,value,id);
            drop(path); drop(value); return;
        }
        case PIXELS:
            put(at(f,REG),copy(a),map(OBJECT)); return;
        case EACH: {
            V *regs=at(f,REG), *x=get(regs,b);
            bool stream=x && x->domain==STREAM_VALUE && x->dict;
            char *text=stream ? NULL : numeric_text(x);
            size_t pos=(size_t)number(at(f,ORDINAL));
            if (pos>=(stream ? x->n : strlen(text))) {
                size_t pc=(size_t)number(at(f,CURSOR));
                while (pc<ctx->code->n && opcode(VAL(ctx->code,pc))!=END_EACH) ++pc;
                set(f,CURSOR,index_key(pc+1)); set(f,ORDINAL,index_key(0));
            } else if (stream) {
                V *sym=VAL(x,pos);
                put(regs,copy(a),sym->domain==CHAR_VALUE ? copy(sym) : num(CHAR_VALUE,'?'));
                set(f,ORDINAL,index_key(pos+1));
                set(f,SOURCE,index_key(number(at(f,CURSOR))-1));
            } else {
                const unsigned char *bytes=(const unsigned char *)text+pos;
                V *sym=cell_character(&bytes);
                put(regs,copy(a),sym ? sym : num(CHAR_VALUE,'?'));
                set(f,ORDINAL,index_key(sym ? (size_t)(bytes-(const unsigned char *)text) : pos+1));
                set(f,SOURCE,index_key(number(at(f,CURSOR))-1));
            }
            free(text); return;
        }
        case END_EACH: set(f,CURSOR,copy(at(f,SOURCE))); return;
        case LOOKUP: {
            V *regs=at(f,REG), *glyph=map(OBJECT), *sym=get(regs,b);
            unsigned char bits[7]={0};
            char needle[]={' ',(char)number(sym),':',0};
            const char *path=number(sym) && number(sym)<128 ? strstr(font,needle) : NULL;
            path=path ? path+1 : strstr(font,"?:");
            for (size_t j=0; j<7; ++j) {
                unsigned row=0;
                sscanf(path+2+2*j,"%2x",&row);
                bits[j]=(unsigned char)row;
            }
            set(glyph,1,copy(sym)); set(glyph,2,blob(DEVICE,bits,7));
            put(regs,copy(a),glyph); return;
        }
        case APPEND: {
            V *regs=at(f,REG), *dest=get(regs,a);
            if (dest && dest->dict) append(dest,copy(get(regs,b)));
            return;
        }
        case SOUND: {
            if (number(at(ctx->cell,ENDPOINT))!=2) { fault(ctx,BAD_ARGUMENT,id); return; }
            V *port=index_key(1), *q=queue(ctx->cell,INPUTS,port);
            if (!COUNT(q)) { drop(port); return; }
            claim_position(ctx,port,q);
            V *x=shift(q);
            put(at(ctx->cell,SIGNALS),copy(port),copy(x));
            if (ctx->hooks.output)
                ctx->hooks.output(ctx->cell,port,x,ctx->hooks.ctx);
            publish(ctx,port,x); drop(port); drop(x); return;
        }
        default:
            /* Unknown instructions never evaluate their operands. */
            fault(ctx,UNKNOWN_OP,id); return;
    }
}
/* A replica shares the owner's incoming routes, not its queued events. */
static bool has_input_device(V *s,V *cell) {
    V *id=at(cell,REPLICA_OF), *routes=at(s,ROUTES);
    if (!id) id=at(cell,ID);
    for (size_t i=0;i<COUNT(routes);++i) {
        V *e=VAL(routes,i);
        if (!at(e,INPUT) || !equal(at(e,TARGET),id,false)) continue;
        V *source=sender(s,e);
        if (source && device_source(source)) return true;
    }
    return false;
}
static bool pending(V *c) {
    V *ports=at(c,INPUTS);
    for (size_t i=0; i<ports->n; ++i) if (COUNT(VAL(ports,i))) return true;
    return false;
}
static bool sleeping(const V *c) {
    V *fs=at(c,FRAME);
    for (size_t i=0;i<COUNT(fs);++i)
        if (number(at(VAL(fs,i),STATUS))!=ASLEEP) return false;
    return COUNT(fs)!=0;
}
static bool outbound(const V *c) {
    V *ports=at(c,OUTPUTS);
    for (size_t i=0;i<COUNT(ports);++i) if (COUNT(VAL(ports,i))) return true;
    return false;
}
static bool isolated(V *s,V *c) {
    if (at(c,ENDPOINT) || pending(c) || outbound(c) || !sleeping(c) ||
        COUNT(at(c,DESTINATIONS)) || COUNT(at(c,PASSAGES))) return false;
    V *routes=at(s,ROUTES), *id=at(c,ID), *cells=at(s,INSTANCES);
    for (size_t i=0;i<COUNT(routes);++i) {
        V *e=VAL(routes,i);
        if (equal(at(e,SOURCE),id,false) || equal(at(e,TARGET),id,false) ||
            (at(c,REPLICA_OF) && equal(at(e,TARGET),at(c,REPLICA_OF),false))) return false;
    }
    for (size_t i=0;i<COUNT(cells);++i)
        if (get(at(VAL(cells,i),DESTINATIONS),id)) return false;
    return true;
}
/* Disconnect inbound traffic immediately. Outbound edges remain usable by
   delivery until their own FIFO is empty. Keep the instance for inspection. */
static void handoff(V *s,V *c) {
    V *group=at(c,REPLICAS), *cells=at(s,INSTANCES);
    if (!COUNT(group)) return;
    V *successor=NULL, *live=map(MAP);
    for (size_t i=0;i<group->n;++i) {
        V *candidate=get(cells,VAL(group,i));
        if (!candidate || number(at(candidate,STATUS))==APOPTOSIS) continue;
        if (!successor) successor=candidate;
        append(live,copy(at(candidate,ID)));
    }
    set(c,REPLICAS,map(MAP));
    if (!successor) { drop(live); return; }
    if (at(c,LAST_LOAD)) set(successor,LAST_LOAD,copy(at(c,LAST_LOAD)));
    V *key=index_key(REPLICA_OF), *id=at(successor,ID);
    erase(successor,key); drop(key);
    set(successor,REPLICAS,live);
    for (size_t i=1;i<live->n;++i)
        set(get(cells,VAL(live,i)),REPLICA_OF,copy(id));
    V *routes=at(s,ROUTES);
    for (size_t i=0;i<COUNT(routes);++i) {
        V *e=VAL(routes,i);
        if (!at(e,INPUT) || !equal(at(e,TARGET),at(c,ID),false)) continue;
        set(e,TARGET,copy(id)); set(e,REWIRED,index_key(1));
        queue(successor,INPUTS,at(e,INPUT));
        if (!at(s,OVERRIDES)) set(s,OVERRIDES,map(MAP));
    }
}
static void retire(V *s,V *c) {
    if (at(c,RETIRED)) return;
    handoff(s,c);
    V *id=at(c,ID), *routes=at(s,ROUTES), *cells=at(s,INSTANCES);
    for (size_t i=COUNT(routes);i;--i) {
        V *e=VAL(routes,i-1);
        if (equal(at(e,TARGET),id,false) ||
            (equal(at(e,SOURCE),id,false) && !COUNT(get(at(c,OUTPUTS),at(e,OUTPUT)))))
            erase(routes,KEY(routes,i-1));
    }
    for (size_t i=0;i<COUNT(cells);++i) {
        V *dest=at(VAL(cells,i),DESTINATIONS);
        if (dest) erase(dest,id);
    }
    if (!outbound(c)) set(c,RETIRED,index_key(1));
}
/* Re-evaluate only guards observing this transition. In particular do not
   replay ordinary reads, delays or Kernel control instructions. */
static void notify_state(V *s,V *c,Hooks hooks,bool proposal) {
    V *ks=at(c,KERNELS);
    for (size_t k=0;k<COUNT(ks);++k) {
        V *key=KEY(ks,k), *code=VAL(ks,k);
        Context ctx={s,c,get(at(c,FRAME),key),key,code,hooks,NULL};
        for (size_t i=0;i<COUNT(code);++i) {
            V *ins=VAL(code,i);
            if (opcode(ins)!=IF) continue;
            V *guard=at(arguments(ins),1), *body=at(arguments(ins),2);
            V *left=at(arguments(guard),1);
            uint64_t field=opcode(left), action=opcode(body);
            if (COUNT(arguments(left)) || (proposal ? field!=NEXT_STATE : field!=STATE && field!=PREV_STATE)) continue;
            if (action==SLEEP || action==WAKE || action==DELAY || action==WAIT || action==IF ||
                (action==SET && opcode(at(arguments(body),1))==KERNEL)) continue;
            execute(&ctx,ins);
        }
    }
}
static void enter_state(V *s,V *c,Hooks hooks,unsigned state) {
    if (number(at(c,STATUS))==state) return;
    transition(c,state);
    notify_state(s,c,hooks,false);
}
static V *clone_local(V *s,V *mother) {
    V *child=replicate(s,mother);
    if (!child) return NULL;
    V *owner=at(mother,REPLICA_OF) ? get(at(s,INSTANCES),at(mother,REPLICA_OF)) : mother;
    if (!owner) owner=mother;
    if (!at(owner,REPLICAS)) {
        set(owner,REPLICAS,map(MAP));
        append(at(owner,REPLICAS),copy(at(owner,ID)));
    }
    append(at(owner,REPLICAS),copy(at(child,ID)));
    set(child,REPLICA_OF,copy(at(owner,ID)));
    set(owner,NEXT_REPLICA,index_key(COUNT(at(owner,REPLICAS))-1));
    for (int field=INPUTS;field<=OUTPUTS;++field) {
        V *ports=at(mother,field);
        for (size_t i=0;i<COUNT(ports);++i) queue(child,field,KEY(ports,i));
    }
    V *routes=at(s,ROUTES);
    size_t count=COUNT(routes);
    for (size_t i=0;i<count;++i) {
        V *edge=VAL(routes,i);
        if (!equal(at(edge,SOURCE),at(mother,ID),false) || !at(edge,INPUT)) continue;
        V *out=copy(edge);
        set(out,SOURCE,copy(at(child,ID))); set(out,REWIRED,index_key(1));
        append(routes,out);
        if (!at(s,OVERRIDES)) set(s,OVERRIDES,map(MAP));
    }
    return child;
}
#include "evolution.inc"
static void fitness(V *s,V *c,const CellPolicy *policy) {
    set(c,FITNESS_RUNS,index_key(number(at(c,FITNESS_RUNS))+1));
    if (!policy || !policy->mutate) {
        if (!COUNT(at(at(c,FITNESS_DATA),3))) evolve_concurrent(s,c,NULL);
        return;
    }
    const V *program=policy->mutate(c,policy->ctx);
    if (!program || !validate(program) || COUNT(at(program,CELLS))!=1) return;
    V *candidate=VAL(at(program,CELLS),0), *ks=at(candidate,KERNELS);
    if (!COUNT(ks) || !equal(at(candidate,ENDPOINT),at(c,ENDPOINT),false) ||
        equal(ks,at(c,KERNELS),true)) return;
    V *child=clone_local(s,c);
    if (!child) return;
    set(child,KERNELS,copy(ks));
    set(child,FRAME,map(MAP));
    for (size_t i=0;i<COUNT(ks);++i) put(at(child,FRAME),copy(KEY(ks,i)),frame());
    V *mutation=map(OBJECT);
    set(mutation,ID,copy(at(c,ID))); set(mutation,AGE,copy(at(c,AGE)));
    set(mutation,KERNELS,copy(ks)); append(at(child,ANCESTRY),mutation);
}
static void settle(V *s,V *c,Hooks hooks,const CellPolicy *policy) {
    enter_state(s,c,hooks,RUNNING);
    V *sample=at(c,ASSESSMENT);
    if (sample) {
        if (!policy || !policy->propose) assess_sample(s,c,sample);
        V *key=index_key(ASSESSMENT); erase(c,key); drop(key);
    }
    unsigned automatic=policy && policy->propose ? policy->propose(c,policy->ctx) :
        sleeping(c) && !pending(c) ? ASLEEP : 0;
    V *requests=at(c,REQUESTS);
    if (automatic && !COUNT(requests)) request_state(c,automatic,true);
    unsigned visited=0;
    while (COUNT(requests)) {
        unsigned state=(unsigned)number(KEY(requests,0));
        bool automatic=number(VAL(requests,0))==0;
        erase(requests,KEY(requests,0));
        if (state!=CLONING && state!=FITNESS && state!=APOPTOSIS && state!=ASLEEP) continue;
        if ((visited & (1u<<state)) || (automatic && at(at(c,DISABLED),state))) continue;
        visited|=1u<<state;
        set(c,PROPOSED,index_key(state));
        notify_state(s,c,hooks,true);
        set(c,PROPOSED,null_value());
        if (automatic && at(at(c,DISABLED),state)) continue;
        if (state==ASLEEP && (!sleeping(c) || pending(c) || COUNT(requests))) continue;
        if (state==CLONING) {
            V *targets=at(c,CLONE_TO);
            V *first=COUNT(targets) ? KEY(targets,0) : NULL;
            if (first && first->domain && !equal(first,at(s,HOST_NAME),false))
                set(c,PROPOSED,index_key(MIGRATION));
            else if (COUNT(requests)) set(c,PROPOSED,copy(KEY(requests,0)));
        }
        enter_state(s,c,hooks,state);
        if (state==APOPTOSIS) { retire(s,c); return; }
        if (state==ASLEEP) return;
        if (state==CLONING) {
            V *targets=at(c,CLONE_TO);
            if (!COUNT(targets)) {
                V *child=clone_local(s,c);
                if (automatic) evolve(c,child);
            }
            for (size_t j=0;j<COUNT(targets);++j) {
                V *dest=KEY(targets,j);
                if (!dest->domain || equal(dest,at(s,HOST_NAME),false)) clone_local(s,c);
                else if (get(at(s,PEERS),dest)) {
                    V *proxy=clone_local(s,c);
                    if (proxy) set(proxy,REMOTE_TO,copy(dest));
                } else if (hooks.alarm) {
                    V *item=map(OBJECT), *k=index_key(1);
                    set(item,1,index_key(BAD_ARGUMENT)); set(item,2,num(PRIMITIVE,CLONE));
                    hooks.alarm(c,k,item,hooks.ctx);
                    drop(item); drop(k);
                }
            }
            set(c,CLONE_TO,map(MAP));
        }
        if (state==FITNESS) fitness(s,c,policy);
        set(c,PROPOSED,null_value());
        enter_state(s,c,hooks,RUNNING);
    }
}
static bool sink(V *c) { return !COUNT(at(c,FRAME)) && (number(at(c,ENDPOINT))==1 || number(at(c,ENDPOINT))==3); }
static bool valid_image(const V *s) {
    if (!s || s->domain!=STATE_IMAGE || !validate(at(s,PROGRAM_IMAGE))) return false;
    V *cells=at(s,INSTANCES), *edges=at(s,ROUTES);
    if (!COUNT(cells) || !edges || !edges->dict || !at(s,CLOCK) ||
        !at(s,ORGANISM_MEMORY) || !at(s,TISSUE_MEMORY)) return false;
    const unsigned maps[]={FRAME,KERNELS,DREAM,INPUTS,OUTPUTS,SIGNALS,LAST,EXPERIENCES,ANCESTRY};
    for (size_t i=0; i<cells->n; ++i) {
        V *c=VAL(cells,i);
        if (!equal(at(c,ID),KEY(cells,i),false) || !at(c,PARENT) ||
            (!at(c,IMPORTED) && !at(at(at(s,PROGRAM_IMAGE),CELLS),number(at(c,GENETICS))))) return false;
        for (size_t j=0; j<sizeof maps/sizeof *maps; ++j) {
            V *part=at(c,maps[j]);
            if (!part || !part->dict) return false;
        }
        V *fs=at(c,FRAME);
        for (size_t j=0; j<fs->n; ++j) {
            V *f=VAL(fs,j), *code=get(at(c,KERNELS),KEY(fs,j));
            if (!valid_kernel(code,c) || !at(f,REG) || !at(f,REG)->dict ||
                !at(f,CURSOR) || number(at(f,CURSOR))>code->n) return false;
        }
        for (int field=INPUTS; field<=OUTPUTS; ++field) {
            V *ports=at(c,field);
            for (size_t j=0; j<ports->n; ++j)
                if (!VAL(ports,j)->dict) return false;
        }
    }
    for (size_t i=0; i<edges->n; ++i) {
        V *e=VAL(edges,i), *from=sender(s,e), *to=get(cells,at(e,TARGET));
        if (!get(at(from,OUTPUTS),at(e,OUTPUT))) return false;
        if (at(e,EXPORT_GRAPH)) {
            if (!exports_to(s,at(e,TARGET))) return false;
        } else if (at(e,ACTION)) {
            if (!at(at(s,LIVE_TISSUES),number(at(e,TARGET)))) return false;
        } else if (!get(at(to,INPUTS),at(e,INPUT))) return false;
    }
    return true;
}
int run(V *s,uint64_t budget,Hooks hooks) {
    const CellPolicy policy={NULL,NULL,NULL,60000};
    return run_policy(s,budget,hooks,&policy);
}
int run_policy(V *s,uint64_t budget,Hooks hooks,const CellPolicy *policy) {
    if (!valid_image(s)) return -1;
    V *cells=at(s,INSTANCES);
    if (!COUNT(cells) || !at(s,ROUTES) || !at(s,ROUTES)->dict) return -1;
    while (budget--) {
        int changed=deliver(s);
        if (changed<0) return -1;
        uint64_t clock=number(at(s,CLOCK)), next=UINT64_MAX;
        bool progress=changed!=0, waiting=false;
        V *deferred=NULL;
        size_t n=cells->n;
        for (size_t i=0; i<n; ++i) {
            V *c=VAL(cells,i), *frames=at(c,FRAME);
            if (!frames || !at(c,INPUTS)) return -1;
            if (at(c,REMOTE_TO)) continue;
            if (number(at(c,STATUS))==APOPTOSIS) { retire(s,c); continue; }
            if (!at(c,REQUESTS)) set(c,REQUESTS,map(MAP));
            if (policy && policy->idle_ticks && sleeping(c) && !at(at(c,DISABLED),APOPTOSIS)) {
                if (!isolated(s,c)) set(c,IDLE_SINCE,null_value());
                else if (!at(c,IDLE_SINCE) || at(c,IDLE_SINCE)->domain==NIL) set(c,IDLE_SINCE,index_key(clock));
                else if (clock-number(at(c,IDLE_SINCE))>=policy->idle_ticks) {
                    request_state(c,APOPTOSIS,true);
                    settle(s,c,hooks,policy); progress=true; continue;
                }
            }
            bool startup=!at(c,STARTED) && number(at(c,STATUS))==BIRTH;
            if (at(c,ENDPOINT) && startup && !pending(c)) continue;
            if (sink(c)) {
                V *ports=at(c,INPUTS);
                for (size_t j=0; j<ports->n; ++j) {
                    V *q=VAL(ports,j);
                    while (COUNT(q)) {
                        V *item=shift(q);
                        if (hooks.output) hooks.output(c,KEY(ports,j),item,hooks.ctx);
                        drop(item); progress=true;
                    }
                }
                continue;
            }
            /* A reactive device handler waits for a real event, including
               on a new local replica. A queued NULL is a real event. */
            if (startup && at(c,INPUTS)->n && !pending(c) &&
                COUNT(frames)==1) {
                V *code=get(at(c,KERNELS),KEY(frames,0));
                if (COUNT(code)) {
                    V *last=VAL(code,code->n-1);
                    bool read=opcode(VAL(code,0))==READ_REG &&
                              opcode(at(arguments(VAL(code,0)),1))==INPUT;
                    if (opcode(last)==SLEEP && !COUNT(arguments(last)) &&
                        (read || has_input_device(s,c))) continue;
                }
            }
            /* Prefer a queued stimulus at startup. When producers go idle, even a
               connected Kernel with no incoming stimulus must get its first turn. */
            if (startup && at(c,INPUTS)->n && !pending(c) &&
                !number(at(c,READY)) && clock<256) { if (!deferred) deferred=c; continue; }
            if (startup) set(c,STARTED,index_key(1));
            bool completed=false;
            size_t count=frames->n;
            for (size_t j=0; j<count; ++j) {
                V *f=VAL(frames,j), *key=KEY(frames,j), *code=get(at(c,KERNELS),key);
                if (!COUNT(code)) return -1;
                if (number(at(f,STATUS))==ASLEEP) continue;
                uint64_t when=number(at(f,READY));
                if (when>clock) { if (when<next) next=when; continue; }
                uint64_t pc=number(at(f,CURSOR));
                if (pc>=code->n) { advance_position(s,f); clear_book(f); pc=0; set(f,REG,map(MAP)); }
                uint64_t before=number(at(f,STATUS));
                if (before==BIRTH) transition(f,RUNNING);
                set(f,CURSOR,index_key(pc+1));
                /* Lifecycle requests settle at cycle boundaries. */
                Context ctx={s,c,f,key,code,hooks,NULL};
                V *ins=copy(VAL(code,pc));
                execute(&ctx,ins);
                drop(ins);
                f=VAL(frames,j);
                if (number(at(f,STATUS))==ASLEEP ||
                    number(at(f,CURSOR))>=COUNT(get(at(c,KERNELS),KEY(frames,j))) ||
                    (number(at(f,STATUS))==WAITING && before!=WAITING)) completed=true;
                if (number(at(f,STATUS))==WAITING) {
                    if (number(at(f,CURSOR))==pc) {
                        waiting=true;
                        if (before!=WAITING) progress=true;
                    } else { transition(f,RUNNING); progress=true; }
                } else progress=true;
                if (number(at(f,STATUS))==ASLEEP) {
                    V *arrivals=at(f,ARRIVALS);
                    bool resume=number(at(f,CONSUMED)) && pending(c);
                    for (size_t k=0;k<COUNT(arrivals);++k) {
                        uint64_t count=number(VAL(arrivals,k));
                        if (count>1 && COUNT(get(at(c,INPUTS),KEY(arrivals,k)))) {
                            put(arrivals,copy(KEY(arrivals,k)),index_key(count-1));
                            resume=true;
                        } else put(arrivals,copy(KEY(arrivals,k)),index_key(0));
                    }
                    if (resume) transition(f,RUNNING);
                }
                if (number(at(f,CURSOR))==0) set(f,CONSUMED,index_key(0));
            }
            if (completed) settle(s,c,hooks,policy);
        }
        if (!progress && next==UINT64_MAX && deferred) {
            set(deferred,READY,index_key(1)); progress=true;
        }
        if (!progress && next==UINT64_MAX) return waiting ? 2 : 0;
        uint64_t tick=progress ? 1 : next-clock;
        set(s,CLOCK,index_key(clock+tick));
        for (size_t i=0; i<n; ++i) {
            V *c=VAL(cells,i);
            set(c,AGE,index_key(number(at(c,AGE))+tick));
        }
    }
    return 1;
}
#include "network-fitness.inc"
