#include "cell.h"
#include <stdlib.h>
#include <string.h>
#include <errno.h>

int replace_output(const char *from,const char *to);

/* Count both keys and values. Keep graph expansion limits independent. */
#define CELL_CODEC_NODES 1048576u

static const unsigned char magic[] = {'C','E','L','L',1};
static bool emit(Buffer *b, const void *p, size_t n) {
    if (n > CELL_LIMIT-b->len) return false;
    if (b->len+n > b->cap) {
        size_t cap = b->cap ? b->cap : 64;
        while (cap < b->len+n) cap *= 2;
        unsigned char *data = realloc(b->data,cap);
        if (!data) return false;
        b->data = data;
        b->cap = cap;
    }
    if (n) memcpy(b->data+b->len,p,n);
    b->len += n;
    return true;
}
static bool var(Buffer *b, uint64_t x) {
    do {
        unsigned char byte = (x & 127) | (x > 127 ? 128 : 0);
        if (!emit(b,&byte,1)) return false;
        x >>= 7;
    } while (x);
    return true;
}
bool valid_reference(const V *v) {
    if (!v || v->domain!=REFERENCE || COUNT(v)!=1) return false;
    const V *key=KEY(v,0), *args=VAL(v,0);
    if (key->domain!=PRIMITIVE || key->dict || !key->n || key->n>8 ||
        args->domain!=MAP || !args->dict) return false;
    for (size_t i=0;i<args->n;i++)
        if (KEY(args,i)->domain!=NUMBER || number(KEY(args,i))!=i+1) return false;
    uint64_t op=number(key);
    switch (op) {
#define CELL_ARITY(id,lo,hi) case id: if ((int64_t)args->n < (lo) || ((hi)>=0 && (int64_t)args->n > (hi))) return false; break;
#include "operands.inc"
#undef CELL_ARITY
        default: break; /* a future primitive still has a dictionary */
    }
    if ((op==SET || op==IF || op==WAIT) && VAL(args,0)->domain!=REFERENCE) return false;
    return op!=IF || VAL(args,1)->domain==REFERENCE;
}
static bool valid_node(const V *v) {
    if (v->domain == NIL) return !v->dict && !v->n;
    if (v->domain == BYTE || v->domain == BOOL_VALUE)
        return !v->dict && v->n == 1 && (v->domain != BOOL_VALUE || v->data[0] <= 1);
    switch (v->domain) {
        case MAP: case CODE: case GENOME: case PROGRAM: case STATE_IMAGE:
        case ORIGIN: case OBJECT: case DOMAIN_DEF:
        case FIFO_VALUE: case STREAM_VALUE: case DATA_LIST: case DATA_RECORD:
            return v->dict;
        case REFERENCE: return valid_reference(v);
        case DEVICE: case BRIDGE_TEXT: case BRIDGE_JSON: case NUMERIC_LABEL:
            return !v->dict;
    }
    if (!numeric_valid(v)) return false;
    if (v->domain == PRIMITIVE || v->domain == CHANNEL ||
        v->domain == CELL_REF || v->domain == TISSUE_REF || v->domain == DOMAIN_ID)
        return !v->dict && v->n && v->n<=8 && (v->n == 1 || v->data[v->n-1]);
    return true;
}
static bool stack_ok(const V *v) {
    if (!v || v->domain != MAP || !COUNT(v)) return false;
    for (size_t i=0; i<v->n; ++i)
        if (KEY(v,i)->domain != NUMBER || number(KEY(v,i)) != i+1) return false;
    return true;
}
static bool write_node(Buffer *b, const V *v, size_t depth, size_t *nodes) {
    if (!v || depth > CELL_DEPTH || ++*nodes > CELL_CODEC_NODES || !valid_node(v)) return false;
    unsigned char flags = v->dict | (v->anomaly ? 2 : 0);
    if (!var(b,v->domain) || !emit(b,&flags,1) || !var(b,v->n)) return false;
    if (!v->dict && !emit(b,v->data,v->n)) return false;
    for (size_t i=0; i<COUNT(v); ++i)
        if (!write_node(b,KEY(v,i),depth+1,nodes) ||
            !write_node(b,VAL(v,i),depth+1,nodes)) return false;
    return !v->anomaly || (stack_ok(v->anomaly) && write_node(b,v->anomaly,depth+1,nodes));
}
bool encode(const V *v, bool file, Buffer *out) {
    Buffer payload = {0}, result = {0};
    size_t nodes = 0;
    bool ok = write_node(&payload,v,0,&nodes);
    if (file && ok) ok = emit(&result,magic,sizeof magic) && var(&result,payload.len)
                      && emit(&result,payload.data,payload.len);
    if (!file && ok) { *out = payload; return true; }
    free(payload.data);
    if (!ok) { free(result.data); return false; }
    *out = result;
    return true;
}

typedef struct { const unsigned char *p, *end; size_t nodes; } Reader;
static bool read_var(Reader *r, uint64_t *x) {
    *x = 0;
    for (unsigned shift=0; shift<64 && r->p<r->end; shift+=7) {
        unsigned b = *r->p++;
        if (shift == 63 && b>1) return false;
        *x |= (uint64_t)(b & 127) << shift;
        if (!(b & 128)) return !shift || b != 0;
    }
    return false;
}
static V *read_node(Reader *r, size_t depth) {
    uint64_t domain,n;
    if (depth > CELL_DEPTH || ++r->nodes > CELL_CODEC_NODES ||
        !read_var(r,&domain) || r->p == r->end) return NULL;
    unsigned flags = *r->p++;
    if (flags>3 || !read_var(r,&n) || n>(uint64_t)(r->end-r->p)) return NULL;
    V *v;
    if (flags & 1) {
        if (n > (CELL_CODEC_NODES-r->nodes)/2 || n > (uint64_t)(r->end-r->p)/6) return NULL;
        v = map(domain);
        for (size_t i=0; i<n; ++i) {
            V *key = read_node(r,depth+1);
            if (!key || get(v,key)) { drop(key); goto fail; }
            V *item = read_node(r,depth+1);
            if (!item) { drop(key); goto fail; }
            put(v,key,item);
        }
    } else {
        v = blob(domain,r->p,(size_t)n);
        r->p += n;
    }
    if (!valid_node(v)) goto fail;
    if (flags & 2) {
        v->anomaly = read_node(r,depth+1);
        if (!stack_ok(v->anomaly)) goto fail;
    }
    return v;
fail:
    drop(v);
    return NULL;
}
V *decode(const void *data, size_t n, bool file) {
    if (!data || !n || n>CELL_LIMIT) return NULL;
    Reader r = {data,(const unsigned char *)data+n,0};
    if (file) {
        if (n<sizeof magic || memcmp(data,magic,sizeof magic)) return NULL;
        r.p += sizeof magic;
        uint64_t len;
        if (!read_var(&r,&len) || len != (uint64_t)(r.end-r.p)) return NULL;
    }
    V *v = read_node(&r,0);
    if (r.p != r.end) { drop(v); return NULL; }
    return v;
}
V *load_binary(const char *path) {
    FILE *f = fopen(path,"rb");
    if (!f) return NULL;
    Buffer b = {0};
    unsigned char chunk[8192];
    size_t n;
    while ((n=fread(chunk,1,sizeof chunk,f)) && emit(&b,chunk,n)) {}
    V *v = !n && !ferror(f) ? decode(b.data,b.len,true) : NULL;
    free(b.data);
    fclose(f);
    return v;
}
bool save_binary(const char *path, const V *v) {
    /* A typo must not turn a source file into a Genome, or a Genome into
       a checkpoint. Only replace a readable CELL/1 file of the same kind. */
    if (!v) return false;
    FILE *existing=fopen(path,"rb");
    if (existing) {
        fclose(existing);
        V *previous=load_binary(path);
        bool same=previous && previous->domain==v->domain;
        drop(previous);
        if (!same) {
            fprintf(stderr,"Refusing to overwrite an unrelated file: %s\n",path);
            return false;
        }
    } else if (errno!=ENOENT) return false;
    Buffer b = {0};
    if (!encode(v,true,&b)) return false;
    /* Keep the old image intact on write failure. Stage beside the target
       so replacement never crosses filesystems. */
    char *tmp=allocate(strlen(path)+32);
    FILE *f=NULL;
    for (unsigned i=0;i<32 && !f;i++) {
        sprintf(tmp,"%s.tmp.%u",path,i);
        f=fopen(tmp,"wbx");
        if (!f && errno!=EEXIST) break;
    }
    bool ok=false;
    if (f) {
        ok=fwrite(b.data,1,b.len,f)==b.len;
        if (fclose(f)) ok=false;
        if (ok) ok=replace_output(tmp,path)==0;
        if (!ok) remove(tmp);
    }
    if (!ok) fprintf(stderr,"Cannot save CELL/1 file: %s\n",path);
    free(tmp);
    free(b.data);
    return ok;
}
