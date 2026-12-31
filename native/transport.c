#include "cell.h"

/* CELL_CODE uses packet-local references. Visit only membership edges.
   An Entanglement can loop, whereas membership must be acyclic. */
typedef struct {
    V *cells, *tissues, *memory, *out, *ids;
    uint64_t cell_id, tissue_id;
    bool collective, receiving;
} Graph;

static V *record(const V *c) {
    const unsigned fields[]={KERNELS,DREAM,WEIGHTS,DREAM_MODEL,EXPERIENCES,FITNESS_DATA,ANCESTRY,
                             PARENT,ORIGIN_ID,ENDPOINT,SYMBOL};
    V *g=map(GENOME);
    for (size_t j=0; j<sizeof fields/sizeof *fields; ++j)
        if (at(c,fields[j])) set(g,fields[j],copy(at(c,fields[j])));
    for (int field=INPUTS; field<=OUTPUTS; ++field) {
        V *ports=at(c,field), *keys=map(MAP);
        for (size_t i=0; i<COUNT(ports); ++i) put(keys,copy(KEY(ports,i)),map(MAP));
        set(g,field,keys);
    }
    return g;
}

static V *visit(Graph *graph, const V *ref, unsigned depth) {
    if (!ref || !number(ref) || depth>32) return NULL;
    V *known=get(graph->ids,ref);
    if (known) return known->domain ? copy(known) : NULL;
    if (graph->ids->n>=4096) return NULL;
    put(graph->ids,copy(ref),null_value());
    uint64_t id;
    if (ref->domain==CELL_REF) {
        V *c=at(graph->cells,number(ref));
        if (!c || !at(c,KERNELS) || !at(c,DREAM) || graph->cell_id==UINT64_MAX) return NULL;
        id=graph->cell_id++;
        set(at(graph->out,CELLS),id,record(c));
    } else if (ref->domain==TISSUE_REF) {
        V *t=copy(at(graph->tissues,number(ref))), *members=at(t,MEMBERS);
        if (!members || !members->dict) { drop(t); return NULL; }
        for (size_t i=0; i<members->n; ++i) {
            V *member=visit(graph,VAL(members,i),depth+1);
            if (!member) { drop(t); return NULL; }
            drop(VAL(members,i)); VAL(members,i)=member;
        }
        V *orders=at(t,PERMUTATIONS);
        for (size_t i=0; i<COUNT(orders); ++i) {
            V *list=VAL(orders,i);
            for (size_t j=0; j<COUNT(list); ++j) {
                V *local=get(graph->ids,VAL(list,j));
                if (!local || !local->domain) { drop(t); return NULL; }
                drop(VAL(list,j)); VAL(list,j)=copy(local);
            }
        }
        if (graph->tissue_id==UINT64_MAX || (graph->receiving && !plan_order(t))) {
            drop(t); return NULL;
        }
        id=graph->tissue_id++;
        set(at(graph->out,TISSUES),id,t);
        V *memory=at(graph->memory,number(ref));
        if (graph->collective && memory && memory->dict)
            set(at(graph->out,TISSUE_MEMORY),id,copy(memory));
    } else return NULL;
    V *local=num(ref->domain,id);
    put(graph->ids,copy(ref),copy(local));
    return local;
}
static V *packet(void) {
    V *v=map(CODE);
    set(v,FORMAT,index_key(1));
    set(v,CELLS,map(MAP)); set(v,TISSUES,map(MAP)); set(v,TISSUE_MEMORY,map(MAP));
    return v;
}
V *pack_graph(V *s, const V *root, bool collective) {
    Graph graph={at(s,INSTANCES),at(s,LIVE_TISSUES),at(s,TISSUE_MEMORY),
                 packet(),map(MAP),1,1,collective,false};
    V *local=visit(&graph,root,0);
    V *overrides=at(s,OVERRIDES), *links=map(MAP);
    for (size_t i=0;i<COUNT(overrides);++i) {
        V *e=VAL(overrides,i);
        if (!at(e,SOURCE) || !at(e,OUTPUT)) continue;
        V *id=num(CELL_REF,number(at(e,SOURCE))), *src=get(graph.ids,id);
        drop(id);
        if (!src) continue;
        V *link=map(OBJECT), *dst=NULL;
        V *routes=at(s,ROUTES);
        for (size_t j=0;j<COUNT(routes);++j) {
            V *edge=VAL(routes,j);
            if (!at(edge,REWIRED) || !equal(at(e,SOURCE),at(edge,SOURCE),false) ||
                !equal(at(e,OUTPUT),at(edge,OUTPUT),false)) continue;
            id=num(CELL_REF,number(at(edge,TARGET))); dst=get(graph.ids,id); drop(id);
            if (dst) set(link,INPUT,copy(at(edge,INPUT)));
            break;
        }
        set(link,SOURCE,copy(src)); set(link,OUTPUT,copy(at(e,OUTPUT)));
        set(link,TARGET,copy(dst)); append(links,link);
    }
    if (links->n) set(graph.out,LINKS,links); else drop(links);
    drop(graph.ids);
    if (!local) { drop(graph.out); return NULL; }
    set(graph.out,ROOT_REF,local);
    return graph.out;
}

static uint64_t next_tissue(V *ts) {
    uint64_t last=0;
    for (size_t i=0; i<ts->n; ++i)
        if (number(KEY(ts,i))>last) last=number(KEY(ts,i));
    return last+1;
}
static void truncate_map(V *v, size_t n) {
    while (v->n>n) erase(v,KEY(v,v->n-1));
}
static V *single(V *s, const V *value) {
    V *g=copy(at(at(s,PROGRAM_IMAGE),MATERIAL));
    if (g->domain!=GENOME) { drop(g); return NULL; }
    if (value->domain==CODE) set(at(g,KERNELS),1,copy(value));
    else set(at(g,DREAM),0,copy(value));
    V *p=packet();
    set(at(p,CELLS),1,g); set(p,ROOT_REF,num(CELL_REF,1));
    return p;
}
static bool valid_batch(V *batch) {
    V *p=map(PROGRAM);
    set(p,DOMAINS,map(MAP)); set(p,LINKS,map(MAP));
    set(p,CELLS,copy(at(batch,CELLS))); set(p,TISSUES,copy(at(batch,TISSUES)));
    bool ok=validate(p);
    drop(p);
    return ok;
}
/* Stage endpoint overrides before change_members rebuilds the ordinary routes.
   Packet IDs are scoped to this graph. Never attach a foreign machine address. */
static bool restore_links(V *s,const V *links,V *ids) {
    if (!links) return true;
    if (links->domain!=MAP || !links->dict || links->n>4096) return false;
    if (!at(s,OVERRIDES)) set(s,OVERRIDES,map(MAP));
    V *saved=at(s,OVERRIDES);
    for (size_t i=0;i<links->n;++i) {
        V *link=VAL(links,i), *src=get(ids,at(link,SOURCE)), *target=at(link,TARGET);
        V *dst=target && target->domain ? get(ids,target) : NULL;
        V *out=at(link,OUTPUT), *in=at(link,INPUT);
        if (!src || src->domain!=CELL_REF || !out || !target ||
            (target->domain && (!dst || dst->domain!=CELL_REF || !in)) || (!dst && in)) return false;
        V *from=at(at(s,INSTANCES),number(src)), *to=at(at(s,INSTANCES),number(dst));
        if (!from || (dst && !to)) return false;
        for (size_t j=0;j<saved->n;++j) {
            V *prev=VAL(saved,j);
            if ((equal(at(prev,SOURCE),at(from,ID),false) && equal(at(prev,OUTPUT),out,false)) ||
                (dst && equal(at(prev,TARGET),at(to,ID),false) && equal(at(prev,INPUT),in,false))) return false;
        }
        V *edge=map(OBJECT);
        set(edge,SOURCE,copy(at(from,ID))); set(edge,OUTPUT,copy(out));
        if (!get(at(from,OUTPUTS),out)) put(at(from,OUTPUTS),copy(out),map(MAP));
        if (dst) {
            set(edge,TARGET,copy(at(to,ID))); set(edge,INPUT,copy(in));
            if (!get(at(to,INPUTS),in)) put(at(to,INPUTS),copy(in),map(MAP));
            set(edge,REWIRED,index_key(1)); append(at(s,ROUTES),copy(edge));
        }
        append(saved,edge);
    }
    return true;
}
bool import_graph(V *s, const V *target, const V *value, unsigned mode, unsigned wrap) {
    V *ts=at(s,LIVE_TISSUES), *cells=at(s,INSTANCES), *mem=at(s,TISSUE_MEMORY);
    if (!ts || !cells || !mem || !value || !target || mode>PUSH_FRONT) return false;
    bool packed=value->domain==CODE && at(value,FORMAT) && !at(value,FORMAT)->dict;
    /* Foreign CELL_CODE is a carrier, not a native instruction dictionary. */
    if (!value->domain || (value->domain==CODE && !value->dict) || (!packed && wrap==1)) return true;
    V *raw=packed ? NULL : single(s,value);
    const V *p=packed ? value : raw;
    uint64_t first=number(at(s,NEXT_ID)), next=next_tissue(ts);
    if (number(at(p,FORMAT))!=1 || !first || !next ||
        !at(p,CELLS) || !at(p,CELLS)->dict || !at(p,TISSUES) || !at(p,TISSUES)->dict ||
        !at(p,TISSUE_MEMORY) || !at(p,TISSUE_MEMORY)->dict) { drop(raw); return false; }
    Graph graph={at(p,CELLS),at(p,TISSUES),at(p,TISSUE_MEMORY),
                 packet(),map(MAP),first,next,true,true};
    V *root=visit(&graph,at(p,ROOT_REF),0);
    V *gs=at(graph.out,CELLS), *batch=at(graph.out,TISSUES);
    bool ok=root && gs->n==COUNT(graph.cells) && batch->n==COUNT(graph.tissues);
    if (ok && wrap && root->domain==CELL_REF) {
        V *outer=map(OBJECT), *members=map(MAP);
        append(members,root);
        set(outer,MEMBERS,members); set(outer,ORDER,index_key(1));
        set(batch,graph.tissue_id,outer);
        root=num(TISSUE_REF,graph.tissue_id);
    }
    size_t base=cells->n, original=ts->n, memories=mem->n;
    if (ok) ok=base+gs->n<=4096 && original+batch->n<=4096 &&
               (!gs->n || valid_batch(graph.out));
    for (size_t i=0; ok && i<gs->n; ++i) {
        V *g=VAL(gs,i);
        uint64_t id=number(KEY(gs,i));
        if (at(cells,id)) { ok=false; break; }
        V *c=instance(g,id,NULL);
        set(c,GENETICS,num(CELL_REF,0));
        set(c,IMPORTED,index_key(1));
        const unsigned fields[]={PARENT,ORIGIN_ID,EXPERIENCES,FITNESS_DATA,ANCESTRY,INPUTS,OUTPUTS,KERNELS};
        for (size_t j=0; j<sizeof fields/sizeof *fields; ++j)
            if (at(g,fields[j])) set(c,fields[j],copy(at(g,fields[j])));
        V *frames=at(c,FRAME);
        for (size_t j=0; j<frames->n; ++j) {
            V *code=get(at(c,KERNELS),KEY(frames,j)), *last=VAL(code,code->n-1);
            if (number(KEY(last,0))==SLEEP && !COUNT(VAL(last,0))) set(VAL(frames,j),STATUS,index_key(ASLEEP));
        }
        set(cells,id,c);
    }
    for (size_t i=0; ok && i<batch->n; ++i) {
        uint64_t id=number(KEY(batch,i));
        V *memory=at(at(graph.out,TISSUE_MEMORY),id);
        set(ts,id,copy(VAL(batch,i))); set(mem,id,memory ? copy(memory) : map(MAP));
    }
    bool had_overrides=at(s,OVERRIDES)!=NULL;
    size_t routes=COUNT(at(s,ROUTES)), overrides=COUNT(at(s,OVERRIDES));
    if (ok) ok=restore_links(s,at(p,LINKS),graph.ids);
    if (ok) ok=change_members(s,target,root,mode);
    if (ok) set(s,NEXT_ID,index_key(graph.cell_id));
    else {
        truncate_map(at(s,ROUTES),routes);
        if (at(s,OVERRIDES)) truncate_map(at(s,OVERRIDES),overrides);
        if (!had_overrides && at(s,OVERRIDES)) {
            V *key=index_key(OVERRIDES); erase(s,key); drop(key);
        }
        truncate_map(cells,base); truncate_map(ts,original); truncate_map(mem,memories);
    }
    drop(graph.out); drop(graph.ids); drop(root); drop(raw);
    return ok;
}
