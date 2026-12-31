#include "cell.h"

/* Members have stable references. Each sequential slot stores its own
   permutation of those references, shared by all visits at that offset. */
static V *splice(const V *list, size_t i, const V *value) {
    V *out=map(MAP);
    for (size_t j=0; j<=COUNT(list); ++j) {
        if (j==i && value) append(out,copy(value));
        if (j<COUNT(list) && (value || i!=j)) append(out,copy(VAL(list,j)));
    }
    return out;
}
static size_t position(const V *list, const V *ref) {
    for (size_t i=0; i<COUNT(list); ++i)
        if (equal(VAL(list,i),ref,false)) return i;
    return COUNT(list);
}
bool edit_order(V *t, const V *ref, unsigned action) {
    V *m=at(t,MEMBERS), *orders=at(t,PERMUTATIONS);
    size_t base=orders ? (size_t)number(at(t,FIXED)) : 0;
    if (!m || !m->dict || base>m->n || (!orders && number(at(t,ORDER))!=1)) return false;
    bool add=action==PUSH_FRONT || action==PUSH_BACK;
    bool front=action==PUSH_FRONT || action==POP_FRONT;
    if (add && !ref) return false;
    if (at(t,SYMBOL)) {
        if (!add && !m->n) return true;
        if (add && m->n>=4096) return false;
        size_t pos=front ? 0 : m->n-(add ? 0 : 1);
        if (!add && ref) {
            for (size_t j=0;j<m->n;++j) {
                pos=front ? j : m->n-1-j;
                if (equal(VAL(m,pos),ref,false)) break;
                if (j+1==m->n) return true;
            }
        }
        set(t,MEMBERS,splice(m,pos,add ? ref : NULL));
        return true;
    }
    if (orders && !orders->dict) return false;
    for (size_t j=0; j<COUNT(orders); ++j) {
        V *list=VAL(orders,j);
        if (!list->dict || list->n!=m->n-base) return false;
    }
    if (!ref) {
        if (base==m->n) return true;
        V *list=m;
        size_t offset=0;
        for (size_t i=0; i<COUNT(orders); ++i) {
            uint64_t k=number(KEY(orders,i));
            if (k>=offset) { offset=(size_t)k; list=VAL(orders,i); }
        }
        size_t start=list==m ? base : 0;
        if (COUNT(list)<=start) return false;
        ref=VAL(list,front || offset>=list->n-start ? start : list->n-1-offset);
    }
    size_t pos=position(m,ref);
    if (add ? pos<m->n : pos==m->n || pos<base) return true;
    if (add && m->n>=4096) return false;
    V *key=copy(ref);
    for (size_t i=0; i<COUNT(orders); ++i) {
        V *list=VAL(orders,i);
        size_t offset=(size_t)number(KEY(orders,i));
        size_t j=add ? (front || offset>=list->n ? 0 : list->n-offset) : position(list,key);
        VAL(orders,i)=splice(list,j,add ? key : NULL);
        drop(list);
    }
    set(t,MEMBERS,splice(m,add ? (front ? base : m->n) : pos,add ? key : NULL));
    drop(key);
    return plan_order(t);
}

typedef struct { V *in,*out; } Ends;
typedef struct { V *t,*edges; size_t visits; bool failed; } Planner;
static Ends empty(void) { return (Ends){map(MAP),map(MAP)}; }
static void dispose(Ends e) { drop(e.in); drop(e.out); }
static void extend(V *list, const V *values) {
    for (size_t i=0; i<COUNT(values); ++i) append(list,copy(VAL(values,i)));
}
static Ends visit(Planner *p, size_t pos) {
    Ends e=empty();
    if (!pos || pos>COUNT(at(p->t,MEMBERS)) || ++p->visits>4096) p->failed=true;
    else { append(e.in,index_key(pos)); append(e.out,index_key(pos)); }
    return e;
}
static void parallel(Ends e, Ends branch) {
    extend(e.in,branch.in); extend(e.out,branch.out); dispose(branch);
}
static void join(Planner *p, V *from, V *to, bool independent) {
    for (size_t i=0; i<from->n; ++i) for (size_t j=0; j<to->n; ++j) {
        if (p->edges->n>=4096) { p->failed=true; return; }
        V *edge=map(OBJECT);
        set(edge,SOURCE,copy(VAL(from,i))); set(edge,TARGET,copy(VAL(to,j)));
        set(edge,PORT,index_key(!independent && i>0));
        /* Two places can refer to the same producer. Its one output
           fans out to distinct collector inlets, even for equal literals. */
        V *members=at(p->t,MEMBERS);
        bool fork=j>0;
        for (size_t k=0;independent && !fork && k<i;++k)
            fork=equal(VAL(members,number(VAL(from,k))-1),VAL(members,number(VAL(from,i))-1),false);
        set(edge,ORDINAL,index_key(fork));
        append(p->edges,edge);
    }
}
static void chain(Planner *p, Ends *path, Ends next, bool independent) {
    if (!next.in->n) { dispose(next); return; }
    if (!path->in->n) extend(path->in,next.in);
    else join(p,path->out,next.in,independent);
    drop(path->out); path->out=next.out; drop(next.in);
}
static Ends sequence(Planner *p, V *seq, unsigned depth) {
    Ends e=empty();
    V *m=at(p->t,MEMBERS), *steps=at(seq,MEMBERS);
    size_t last=0;
    if (depth>20 || !COUNT(steps)) p->failed=true;
    for (size_t i=0; !p->failed && i<COUNT(steps); ++i) {
        V *stage=VAL(steps,i), *branches=at(stage,BRANCHES), *slot=at(stage,SLOT);
        bool independent=number(at(stage,PORT))!=0;
        Ends item=empty();
        if (branches) {
            for (size_t j=0; !p->failed && j<COUNT(branches); ++j)
                parallel(item,sequence(p,VAL(branches,j),depth+1));
        } else if (slot) {
            bool serial=slot->domain!=NIL;
            V *list=serial ? get(at(p->t,PERMUTATIONS),slot) : m;
            if (!list || !list->dict) p->failed=true;
            size_t start=serial ? 0 : (size_t)number(at(p->t,FIXED));
            for (size_t j=start; !p->failed && j<COUNT(list); ++j) {
                size_t pos=serial ? position(m,VAL(list,j)) : j;
                if (serial) chain(p,&item,visit(p,pos+1),false);
                else parallel(item,visit(p,pos+1));
            }
        } else {
            size_t k=(size_t)number(at(stage,ID));
            if (at(stage,RELATIVE)) {
                size_t n=at(p->t,ANCHOR) ? (size_t)number(at(p->t,FIXED)) : m->n;
                k=k<n ? n-k : 0;
            }
            if (!k || k>m->n) p->failed=true;
            while (!p->failed && last && (last+1<k || k+1<last)) {
                last=last<k ? last+1 : last-1;
                chain(p,&e,visit(p,last),false);
            }
            dispose(item);
            chain(p,&e,visit(p,k),independent);
            last=k;
            continue;
        }
        chain(p,&e,item,independent);
        last=0;
    }
    if (at(seq,FEEDBACK)) {
        join(p,e.out,e.in,false);
        drop(e.out); e.out=map(MAP);
    }
    return e;
}
bool plan_order(V *t) {
    if (!at(t,SCHEMA)) return true;
    Planner p={t,map(MAP),0,false};
    Ends path=sequence(&p,at(t,SCHEMA),0);
    if (p.failed) { dispose(path); drop(p.edges); return false; }
    set(t,ORDER,p.edges); set(t,SOURCE,path.in); set(t,TARGET,path.out);
    return true;
}
