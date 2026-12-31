#include "cell.h"
#include <stdlib.h>
#include <string.h>

void *allocate(size_t bytes) {
    void *p = calloc(1, bytes ? bytes : 1);
    if (!p) { fputs("Cell: out of memory\n", stderr); abort(); }
    return p;
}
V *map(uint64_t domain) {
    V *v = allocate(sizeof *v);
    v->domain = domain;
    v->dict = true;
    return v;
}
V *blob(uint64_t domain, const void *bytes, size_t n) {
    V *v = map(domain);
    v->dict = false;
    v->n = n;
    if (n) {
        v->data = allocate(n);
        memcpy(v->data, bytes, n);
    }
    return v;
}
V *num(uint64_t domain, uint64_t n) {
    unsigned char b[8];
    size_t i = 0;
    do { b[i++] = (unsigned char)n; n >>= 8; } while (n);
    return blob(domain, b, i);
}
V *null_value(void) { return blob(NIL, NULL, 0); }
V *index_key(uint64_t n) { return num(NUMBER, n); }
uint64_t number(const V *v) {
    uint64_t n = 0;
    if (v && !v->dict && v->n <= 8)
        for (size_t i = v->n; i; --i) n = (n << 8) | v->data[i-1];
    return n;
}
void drop(V *v) {
    if (!v) return;
    drop(v->anomaly);
    for (size_t i = 0; i < COUNT(v); ++i) {
        drop(KEY(v,i));
        drop(VAL(v,i));
    }
    if (v->dict) free(v->pairs);
    else free(v->data);
    free(v);
}
bool equal(const V *a, const V *b, bool anomalies) {
    if (!a || !b) return a == b;
    if (a->domain != b->domain || a->dict != b->dict || a->n != b->n) return false;
    if (anomalies && !equal(a->anomaly,b->anomaly,true)) return false;
    if (!a->dict) return !a->n || !memcmp(a->data,b->data,a->n);
    for (size_t i = 0; i < a->n; ++i)
        if (!equal(KEY(a,i),KEY(b,i),anomalies) ||
            !equal(VAL(a,i),VAL(b,i),anomalies)) return false;
    return true;
}
static size_t locate(const V *v, const V *key) {
    if (!v || !v->dict || !key) return SIZE_MAX;
    for (size_t i = 0; i < v->n; ++i)
        if (equal(KEY(v,i),key,false)) return i;
    return SIZE_MAX;
}
V *get(const V *v, const V *key) {
    size_t i = locate(v,key);
    return i == SIZE_MAX ? NULL : VAL(v,i);
}
V *at(const V *v, uint64_t k) {
    unsigned char b[8];
    V key = {.domain=NUMBER,.data=b};
    do { b[key.n++] = (unsigned char)k; k >>= 8; } while (k);
    return get(v,&key);
}
static void insert(V *v, V *key, V *value) {
    if (v->n == v->cap) {
        v->cap = v->cap ? v->cap*2 : 2;
        Pair *p = allocate(v->cap * sizeof *p);
        if (v->n) memcpy(p,v->pairs,v->n*sizeof *p);
        free(v->pairs);
        v->pairs = p;
    }
    v->pairs[v->n++] = (Pair){key,value};
}
void put(V *v, V *key, V *value) {
    if (!v || !v->dict) { drop(key); drop(value); return; }
    size_t i = locate(v,key);
    if (i == SIZE_MAX) { insert(v,key,value); return; }
    /* Anomalies belong to the stored key. A lookup never overwrites it. */
    drop(key);
    drop(VAL(v,i));
    VAL(v,i) = value;
}
void set(V *v, uint64_t key, V *value) { put(v,index_key(key),value); }
void append(V *v, V *value) { set(v,COUNT(v)+1,value); }
void erase(V *v, const V *key) {
    size_t i = locate(v,key);
    if (i == SIZE_MAX) return;
    drop(KEY(v,i));
    drop(VAL(v,i));
    --v->n;
    memmove(v->pairs+i,v->pairs+i+1,(v->n-i)*sizeof(Pair));
}
V *copy(const V *v) {
    if (!v) return null_value();
    V *out = v->dict ? map(v->domain) : blob(v->domain,v->data,v->n);
    for (size_t i = 0; i < COUNT(v); ++i)
        insert(out,copy(KEY(v,i)),copy(VAL(v,i)));
    if (v->anomaly) out->anomaly = copy(v->anomaly);
    return out;
}
void push_anomaly(V *v, V *record) {
    V *stack = map(MAP);
    append(stack,record);
    for (size_t i=0; i<COUNT(v->anomaly); ++i) append(stack,copy(VAL(v->anomaly,i)));
    drop(v->anomaly);
    v->anomaly = stack;
}
void inherit(V *v, const V *from) {
    if (from && from->anomaly) {
        if (!v->anomaly) v->anomaly = map(MAP);
        V *key=num(CHANNEL,8);
        for (size_t i=0; i<COUNT(from->anomaly); ++i) {
            V *entry=VAL(from->anomaly,i), *id=get(entry,key);
            bool seen=false;
            if (id) for (size_t j=0; j<COUNT(v->anomaly); ++j) {
                if (equal(id,get(VAL(v->anomaly,j),key),false)) { seen=true; break; }
            }
            if (!seen) append(v->anomaly,copy(entry));
        }
        drop(key);
    }
}

/* Custom domain IDs are allocated by the archive, never inferred from shape.
   Each entry freezes its own schema. Existing identities are append-only. */
bool define_domain(V *program, uint64_t id, uint64_t previous, const V *schema) {
    V *domains=at(program,DOMAINS);
    if (!domains || !domains->dict || !schema || !schema->dict || id<256 ||
        at(domains,id) || (previous>=256 && !at(domains,previous))) return false;
    V *definition=map(DOMAIN_DEF);
    set(definition,1,num(DOMAIN_ID,previous));
    set(definition,2,copy(schema));
    set(domains,id,definition);
    return true;
}
bool merge_domains(V *program, const V *source) {
    V *dest=at(program,DOMAINS), *other=at(source,DOMAINS);
    if (!dest || !dest->dict || !other || !other->dict) return false;
    for (size_t i=0; i<other->n; ++i) {
        V *old=get(dest,KEY(other,i));
        if (old && !equal(old,VAL(other,i),true)) return false;
    }
    for (size_t i=0; i<other->n; ++i)
        if (!get(dest,KEY(other,i))) put(dest,copy(KEY(other,i)),copy(VAL(other,i)));
    return true;
}

/* Decode a single Unicode scalar, rejecting overlong sequences and surrogates. */
V *cell_character(const unsigned char **bytes) {
    unsigned x=*(*bytes)++;
    if (x<128) return num(CHAR_VALUE,x);
    if (x<194 || x>244) return NULL;
    unsigned n=x<224?1:x<240?2:3;
    x&=63u>>n;
    for (unsigned i=0; i<n; ++i) {
        unsigned b=*(*bytes)++;
        if ((b&192)!=128) return NULL;
        x=(x<<6)|(b&63);
    }
    if ((n==2 && x<2048) || (n==3 && x<65536) || x>0x10ffff ||
        (x>=0xd800 && x<=0xdfff)) return NULL;
    return num(CHAR_VALUE,x);
}
