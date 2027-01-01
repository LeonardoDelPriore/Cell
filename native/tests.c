#include "cell.h"
#ifdef NDEBUG
#undef NDEBUG
#endif
#include <assert.h>
#include <stdlib.h>
#include <string.h>

static void codec(void) {
    V *dict=map(MAP), *key=num(BYTE,1);
    push_anomaly(key,index_key(7));
    set(dict,1,index_key(9));
    put(dict,copy(key),num(BYTE,12));
    put(dict,num(INTEGER,1),num(INTEGER,30));
    V *bare=num(BYTE,1);
    put(dict,copy(bare),num(BYTE,42));
    assert(dict->n==3 && equal(key,KEY(dict,1),true));
    assert(number(get(dict,key))==42 && number(at(dict,1))==9);
    push_anomaly(get(dict,key),index_key(12));
    push_anomaly(get(dict,key),index_key(13));
    erase(dict,bare);
    put(dict,copy(key),null_value());
    assert(equal(KEY(dict,2),key,true));
    push_anomaly(get(dict,key),copy(dict));
    push_anomaly(get(dict,key),index_key(8));
    unsigned char bytes[]={0,255,1,0,9};
    put(dict,null_value(),blob(UINT64_MAX,bytes,sizeof bytes));
    push_anomaly(dict,index_key(3));
    for (int file=0; file<2; ++file) {
        Buffer b={0};
        assert(encode(dict,file,&b));
        V *roundtrip=decode(b.data,b.len,file);
        assert(equal(dict,roundtrip,true));
        for (size_t i=0; i<b.len; ++i) assert(!decode(b.data,i,file));
        b.data[0]=255;
        if (file) assert(!decode(b.data,b.len,true));
        free(b.data); drop(roundtrip);
    }
    const unsigned char golden[]={67,69,76,76,1,4,2,0,1,42};
    V *v=decode(golden,sizeof golden,true);
    assert(v && v->domain==BYTE && number(v)==42);
    Buffer b={0}; assert(encode(v,true,&b));
    assert(b.len==sizeof golden && !memcmp(golden,b.data,b.len));
    free(b.data); drop(v);
    unsigned char duplicate[]={4,1,2,1,0,1,1,0,0,0,1,0,1,1,0,0,0};
    unsigned char noncanonical[]={0x80,0,0,0};
    unsigned char bad_flags[]={1,4,0};
    assert(!decode(duplicate,sizeof duplicate,false));
    assert(!decode(noncanonical,sizeof noncanonical,false));
    assert(!decode(bad_flags,sizeof bad_flags,false));
    V *deep=map(MAP), *child=deep;
    for (int i=0; i<=CELL_DEPTH; ++i) {
        V *next=map(MAP); append(child,next); child=next;
    }
    assert(!encode(deep,false,&b));
    drop(deep); drop(dict); drop(key); drop(bare);
}
static void domains(V *program) {
    V *schema=map(MAP);
    append(schema,num(DOMAIN_ID,BYTE));
    assert(define_domain(program,256,BYTE,schema));
    V *earlier=copy(program);
    append(schema,num(DOMAIN_ID,INTEGER));
    assert(!define_domain(program,256,BYTE,schema));
    assert(define_domain(program,257,256,schema));
    V *values=map(MAP);
    put(values,num(256,5),index_key(1));
    put(values,num(257,5),index_key(2));
    assert(values->n==2 && !equal(KEY(values,0),KEY(values,1),false));
    assert(merge_domains(earlier,program));
    assert(equal(earlier,program,true));
    set(at(at(earlier,DOMAINS),257),2,map(MAP));
    assert(!merge_domains(program,earlier));
    drop(values); drop(schema); drop(earlier);
}
typedef struct { int alarms, frames; char text[100]; } Trace;
static void warning(const V *c, const V *k, const V *item, void *ctx) {
    (void)c; (void)k;
    ++((Trace *)ctx)->alarms;
    assert(number(at(item,1))==UNKNOWN_OP && number(at(item,2))==9001);
}
static void observe(const V *c, const V *port, const V *x, void *ctx) {
    (void)port;
    if (number(at(c,ENDPOINT))!=1) return;
    Trace *t=ctx;
    assert(t->frames==0 && COUNT(x)<sizeof t->text);
    for (size_t i=0; i<COUNT(x); ++i) t->text[i]=(char)number(at(VAL(x,i),1));
    ++t->frames;
}
static void machine(void) {
    V *p=compile_file("native/examples/condivisa.cell",".");
    assert(p && validate(p));
    domains(p);
    V *s=birth(p);
    assert(s);
    V *cells=at(s,INSTANCES), *shared=at(cells,3);
    assert(COUNT(at(shared,INPUTS))==2);
    Trace trace={0};
    Hooks hooks={observe,warning,&trace};
    assert(run(s,2,hooks)==1);
    Buffer b={0}; assert(encode(s,true,&b));
    V *other=decode(b.data,b.len,true); free(b.data);
    assert(equal(s,other,true));
    assert(run(s,200,hooks)==0);
    assert(trace.frames==1 && !strcmp(trace.text,"42"));
    assert(run(other,200,(Hooks){0})==0);
    assert(equal(s,other,true));
    drop(other);
    assert(number(at(at(shared,DREAM),0))==42);
    V *channel=index_key(1);
    assert(number(preferred(at(shared,EXPERIENCES),channel,at(shared,SIGNALS)))==42);
    drop(channel);
    V *port=index_key(1), *value=index_key(555);
    send_input(shared,port,value);
    value->data[0]=0;
    assert(number(VAL(at(at(shared,INPUTS),1),0))==555);
    drop(value); drop(port);
    V *clone=replicate(s,shared), *grandchild=replicate(s,clone);
    assert(number(at(clone,STATUS))==BIRTH && !number(at(clone,AGE)));
    assert(number(at(grandchild,PARENT))==3 && number(at(grandchild,ID))!=3);
    assert(equal(at(grandchild,ORIGIN_ID),at(shared,ORIGIN_ID),true));
    for (int field=INPUTS; field<=LAST; ++field) assert(!COUNT(at(clone,field)));
    set(at(clone,DREAM),0,index_key(8));
    assert(number(at(at(shared,DREAM),0))==42);
    assert(number(at(at(grandchild,DREAM),0))==42);
    assert(number(at(at(at(at(p,CELLS),3),DREAM),0))==0);
    drop(s);
    /* A future primitive replaces ADD. Its two INPUT operands must stay unread. */
    V *ks=at(at(at(p,CELLS),3),KERNELS), *code=at(ks,1), *ins=at(code,2);
    drop(KEY(ins,0)); KEY(ins,0)=num(PRIMITIVE,9001);
    s=birth(p);
    trace=(Trace){0};
    assert(run(s,200,hooks)==0);
    shared=at(at(s,INSTANCES),3);
    assert(trace.alarms==1 && trace.frames==1 && !strcmp(trace.text,"0"));
    assert(at(at(shared,KERNELS),1)->anomaly && !code->anomaly);
    assert(number(at(at(shared,DREAM),0))==0);
    assert(COUNT(at(at(shared,INPUTS),1))==1 && COUNT(at(at(shared,INPUTS),2))==1);
    assert(confidence(at(at(shared,EXPERIENCES),1))<1);
    drop(s); drop(p);
}
static void dictionary_shape(void) {
    V *program=compile_file("native/examples/controllo.cell",".");
    assert(program && validate(program));
    V *g=at(at(program,CELLS),1), *code=at(at(g,KERNELS),1);
    V *ins=at(code,2), *args=VAL(ins,0);
    uint64_t original=ins->domain;
    ins->domain=MAP;
    assert(!validate(program)); ins->domain=original;
    KEY(args,0)->domain=BYTE;
    assert(!validate(program)); KEY(args,0)->domain=NUMBER;
    KEY(code,0)->domain=BYTE;
    assert(!validate(program)); KEY(code,0)->domain=NUMBER;
    assert(validate(program));
    drop(program);
    const unsigned char scalar_code[]={6,0,1,1}, scalar_map[]={4,0,0};
    assert(!decode(scalar_code,sizeof scalar_code,false));
    assert(!decode(scalar_map,sizeof scalar_map,false));
    V *bad=map(REFERENCE);
    put(bad,num(PRIMITIVE,CLONE),map(MAP));
    assert(valid_reference(bad));
    append(VAL(bad,0),index_key(1));
    append(VAL(bad,0),index_key(2));
    assert(!valid_reference(bad));
    drop(bad);
}
static void kernel_anomaly(void) {
    V *p=compile_file("native/examples/controllo.cell",".");
    assert(p);
    V *code=at(at(at(at(p,CELLS),1),KERNELS),1);
    V *ins=at(code,2);
    drop(KEY(ins,0)); KEY(ins,0)=num(PRIMITIVE,9001);
    Buffer b={0}; assert(encode(p,true,&b));
    V *loaded=decode(b.data,b.len,true);
    assert(equal(p,loaded,true)); free(b.data);
    V *s=birth(loaded);
    V *first=at(at(s,INSTANCES),1);
    assert(COUNT(at(at(first,INPUTS),1))==1);
    assert(VAL(at(at(first,INPUTS),1),0)->domain==NIL);
    Trace trace={0};
    assert(run(s,200,(Hooks){observe,warning,&trace})==0);
    assert(trace.alarms==1 && trace.frames==1 && !strcmp(trace.text,"17"));
    assert(COUNT(at(at(first,INPUTS),1))==1);
    /* The same signal context now yields a clean observation. */
    V *current=at(at(first,KERNELS),1);
    drop(current->anomaly); current->anomaly=NULL;
    V *new_code=map(CODE), *assign=map(REFERENCE), *ops=map(MAP);
    V *dest=map(REFERENCE), *port=map(MAP);
    append(port,index_key(1)); put(dest,num(PRIMITIVE,OUTPUT),port);
    append(ops,dest); append(ops,index_key(26));
    put(assign,num(PRIMITIVE,SET),ops);
    append(new_code,assign); append(new_code,copy(at(current,4)));
    set(at(first,KERNELS),1,new_code);
    set(at(at(first,FRAME),1),STATUS,index_key(RUNNING));
    assert(run(s,200,(Hooks){0})==0);
    V *k=index_key(1);
    assert(number(preferred(at(first,EXPERIENCES),k,at(first,SIGNALS)))==26);
    drop(k);
    drop(s); drop(p); drop(loaded);
}
static void library(void) {
    V *p=compile_file("native/examples/libreria.cell",".");
    assert(p);
    assert(COUNT(at(p,CELLS))==5);
    V *s=birth(p);
    assert(run(s,300,(Hooks){0})==0);
    V *sum=at(at(s,INSTANCES),3);
    assert(number(at(at(sum,DREAM),0))==42);
    assert(number(at(at(at(at(p,CELLS),3),DREAM),0))==0);
    drop(s); drop(p);
}
static void numeric_domains(void) {
    const struct { const char *name, *input, *expected; } cases[]={
        {"BIT","3","1"},{"BYTE","256","0"},{"INT","2147483648","-2147483648"},
        {"UINT","-1","4294967295"},{"INT8","128","-128"},{"INT16","65535","-1"},
        {"INT32","4294967295","-1"},{"INT64","9223372036854775808","-9223372036854775808"},
        {"UINT8","-1","255"},{"UINT16","-1","65535"},{"UINT32","-1","4294967295"},
        {"UINT64","-1","18446744073709551615"},{"DURATION","-2.9","-2"},
        {"DECIMAL","0.00100","0.001"},{"FLOAT","16777217","16777216"},
        {"DOUBLE","1e-7","1e-7"},{"RATIONAL","0.25","0.25"},{"BOOL","1","TRUE"},
        {"CHAR","65","A"},{"IMAGINARY","3","3i"},{"COMPLEX","4","4+0i"}
    };
    V *dictionary=map(MAP);
    for (size_t j=0; j<sizeof cases/sizeof *cases; ++j) {
        int type=numeric_domain(cases[j].name);
        V *x=numeric_literal(cases[j].input);
        V *y=numeric_op(CAST,x,NULL,type);
        assert(type && y->domain==(uint64_t)type && !y->anomaly);
        char *s=numeric_text(y);
        assert(!strcmp(s,cases[j].expected));
        free(s); drop(x);
        put(dictionary,copy(y),y);
        assert(dictionary->n==j+1);
    }
    Buffer buf={0};
    assert(encode(dictionary,true,&buf));
    V *loaded=decode(buf.data,buf.len,true);
    assert(equal(dictionary,loaded,true));
    free(buf.data); drop(loaded); drop(dictionary);
    V *a=numeric_literal("999999999999999999999999999999999999999999999999999999999999");
    V *b=index_key(1), *c=numeric_op(ADD,a,b,0);
    char *text=numeric_text(c);
    assert(!strcmp(text,"1000000000000000000000000000000000000000000000000000000000000"));
    free(text); drop(a); drop(b); drop(c);
}
static size_t connections(V *s, unsigned from, unsigned to) {
    V *routes=at(s,ROUTES);
    size_t n=0;
    for (size_t j=0; j<routes->n; ++j) {
        V *e=VAL(routes,j);
        if (number(at(e,SOURCE))==from && number(at(e,TARGET))==to) ++n;
    }
    return n;
}
static V *restore(V *s) {
    Buffer b={0};
    assert(encode(s,true,&b));
    V *out=decode(b.data,b.len,true);
    assert(equal(s,out,true));
    free(b.data); drop(s);
    return out;
}
static void growth(void) {
    V *p=compile_file("native/tests/rami.cell",".");
    assert(p);
    V *s=birth(p), *t=num(TISSUE_REF,1);
    assert(s && connections(s,2,3) && connections(s,4,5));
    for (unsigned id=7; id<=10; ++id) {
        V *r=num(CELL_REF,id);
        assert(change_members(s,t,r,PUSH_BACK));
        assert(change_members(s,t,r,PUSH_BACK));
        drop(r);
    }
    V *h=num(CELL_REF,8);
    assert(change_members(s,t,h,POP_BACK)); drop(h);
    assert(connections(s,9,10)==2 && connections(s,10,7)==2);
    s=restore(s);
    assert(change_members(s,t,NULL,POP_BACK));
    assert(connections(s,2,10) && connections(s,4,10));
    assert(connections(s,10,7)==2 && connections(s,7,3) && connections(s,7,5));
    assert(!connections(s,9,10));
    assert(change_members(s,t,NULL,POP_FRONT));
    assert(connections(s,2,7) && connections(s,4,7));
    assert(change_members(s,t,NULL,POP_BACK));
    assert(connections(s,2,3) && connections(s,4,5));
    assert(equal(p,at(s,PROGRAM_IMAGE),true));
    drop(s); drop(p);
    p=compile_file("native/tests/code.cell",".");
    assert(p); s=birth(p);
    V *g=num(CELL_REF,3);
    assert(change_members(s,t,g,PUSH_BACK));
    V *cells=at(s,INSTANCES), *a=at(cells,1), *b=at(cells,2), *c=at(cells,3);
    V *out=at(at(a,OUTPUTS),1), *in=at(at(b,INPUTS),1);
    append(in,index_key(10)); append(in,index_key(20));
    append(out,index_key(30)); append(out,index_key(40));
    append(at(at(c,INPUTS),1),index_key(50));
    append(at(at(c,OUTPUTS),1),index_key(60));
    set(at(c,SIGNALS),1,index_key(70)); set(at(c,LAST),1,index_key(80));
    assert(change_members(s,t,NULL,POP_BACK));
    assert(run(s,1,(Hooks){0})==1);
    assert(out->n==0 && in->n==4);
    for (size_t i=0; i<4; ++i) assert(number(VAL(in,i))==10*(i+1));
    assert(number(at(at(at(c,INPUTS),1),1))==50);
    assert(number(at(at(at(c,OUTPUTS),1),1))==60);
    assert(number(at(at(c,SIGNALS),1))==70 && number(at(at(c,LAST),1))==80);
    assert(change_members(s,t,g,PUSH_BACK));
    assert(run(s,1,(Hooks){0})>=0 && in->n==5 && number(VAL(in,4))==60);
    drop(s); drop(p);
    p=compile_file("native/tests/ritorno.cell",".");
    assert(p); s=birth(p);
    assert(connections(s,1,2));
    assert(change_members(s,t,g,PUSH_BACK));
    assert(connections(s,1,3) && connections(s,3,3) && !connections(s,3,2));
    assert(change_members(s,t,NULL,POP_FRONT) && connections(s,1,2));
    drop(s); drop(p); drop(g); drop(t);
    assert(!compile_file("native/tests/incompatibile.cell","."));
    p=compile_file("native/tests/parziale.cell",".");
    assert(p); s=birth(p);
    assert(connections(s,2,6) && connections(s,4,6) && connections(s,6,5));
    assert(connections(s,3,5) && !connections(s,3,6));
    assert(COUNT(at(at(at(s,INSTANCES),6),INPUTS))==1);
    drop(s); drop(p);
    p=compile_file("native/tests/parallelo.cell",".");
    assert(p); s=birth(p);
    assert(connections(s,1,2) && connections(s,1,3));
    assert(connections(s,2,4) && connections(s,3,4));
    assert(COUNT(at(at(at(s,INSTANCES),1),OUTPUTS))==1);
    assert(COUNT(at(at(at(s,INSTANCES),4),INPUTS))==1);
    drop(s); drop(p);
    p=compile_file("examples/innesto-dinamico.cell",".");
    assert(p); s=birth(p);
    assert(run(s,3,(Hooks){0})==1);
    V *resumed=restore(copy(s));
    assert(run(s,500,(Hooks){0})==0 && run(resumed,500,(Hooks){0})==0);
    assert(equal(s,resumed,true));
    drop(resumed); drop(s); drop(p);
}
static V *member_at(V *s, uint64_t tissue, unsigned i) {
    V *ref=at(at(at(at(s,LIVE_TISSUES),tissue),MEMBERS),i);
    assert(ref);
    return ref;
}
static void transport(void) {
    V *p=compile_file("native/tests/trasporto.cell",".");
    assert(p);
    for (unsigned collective=0; collective<2; ++collective) {
        V *s=birth(p), *root=num(TISSUE_REF,3), *target=num(TISSUE_REF,4);
        V *a=at(at(s,INSTANCES),1);
        for (unsigned i=1; i<=3; ++i) set(at(at(s,TISSUE_MEMORY),i),0,index_key(40+i));
        V *key=num(BYTE,7), *x=index_key(42);
        send_input(a,key,x);
        put(at(a,SIGNALS),copy(key),copy(x)); put(at(a,LAST),copy(key),copy(x));
        V *q=map(MAP); append(q,x); put(at(a,OUTPUTS),copy(key),q);
        push_anomaly(at(at(a,DREAM),0),index_key(99));
        V *v=restore(pack_graph(s,root,collective));
        assert(v->domain==CODE && COUNT(at(v,CELLS))==3 && COUNT(at(v,TISSUES))==3);
        assert(COUNT(at(v,TISSUE_MEMORY))==(collective ? 3u : 0u));
        set(at(a,DREAM),0,index_key(88));
        assert(import_graph(s,target,v,PUSH_BACK,1));
        s=restore(s);
        uint64_t r=number(member_at(s,4,2));
        uint64_t left=number(member_at(s,r,1)), right=number(member_at(s,r,2));
        assert(left!=1 && right!=2 && r!=3);
        assert(number(at(at(at(s,TISSUE_MEMORY),r),0))==(collective ? 43u : 0u));
        assert(number(at(at(at(s,TISSUE_MEMORY),left),0))==(collective ? 41u : 0u));
        uint64_t id=number(member_at(s,left,1));
        assert(id!=1 && id==number(member_at(s,right,1)));
        V *c=at(at(s,INSTANCES),id);
        assert(number(at(c,PARENT))==1 && COUNT(at(c,KERNELS))==2);
        assert(number(at(c,STATUS))==BIRTH && !number(at(c,AGE)));
        assert(number(at(at(c,DREAM),0))==11 && COUNT(at(at(c,DREAM),0)->anomaly)==1);
        assert(get(at(c,INPUTS),key) && !COUNT(get(at(c,INPUTS),key)));
        assert(get(at(c,OUTPUTS),key) && !COUNT(get(at(c,OUTPUTS),key)));
        assert(!COUNT(at(c,SIGNALS)) && !COUNT(at(c,LAST)));
        V *branch=num(TISSUE_REF,left);
        assert(change_members(s,branch,NULL,POP_BACK));
        assert(connections(s,id,(unsigned)number(member_at(s,left,2))));
        assert(COUNT(at(at(at(s,LIVE_TISSUES),1),MEMBERS))==3);
        /* Decode in a separate program with different local IDs. */
        V *other_program=compile_file("native/tests/code.cell",".");
        V *other=birth(other_program), *dest=num(TISSUE_REF,1);
        assert(other && import_graph(other,dest,v,PUSH_BACK,1));
        other=restore(other);
        uint64_t foreign=number(member_at(other,1,3));
        uint64_t first_path=number(member_at(other,foreign,1));
        uint64_t shared=number(member_at(other,first_path,1));
        assert(number(at(at(at(at(other,INSTANCES),shared),DREAM),0))==11);
        assert(run(other,4,(Hooks){0})>=0);
        drop(other); drop(other_program); drop(dest);
        V *before=copy(s);
        set(v,ROOT_REF,num(TISSUE_REF,9999));
        assert(!import_graph(s,target,v,PUSH_BACK,1) && equal(before,s,true));
        drop(before); drop(branch); drop(key); drop(s); drop(root); drop(target); drop(v);
    }
    drop(p);
    p=compile_file("native/tests/cellula.cell",".");
    assert(p);
    V *s=birth(p);
    assert(run(s,100,(Hooks){0})==0);
    V *child=at(at(s,INSTANCES),number(member_at(s,2,1)));
    assert(COUNT(at(child,KERNELS))==2 && number(at(at(child,DREAM),0))==42);
    assert(number(at(child,PARENT))==1 && !COUNT(at(child,LAST)));
    drop(s); drop(p);
    p=compile_file("native/tests/ripeti.cell",".");
    assert(p); s=birth(p);
    assert(run(s,2,(Hooks){0})==1);
    s=restore(s);
    assert(run(s,100,(Hooks){0})==0);
    uint64_t first=number(member_at(s,4,1)), second=number(member_at(s,4,2));
    assert(COUNT(at(at(at(s,LIVE_TISSUES),first),MEMBERS))==1);
    assert(COUNT(at(at(at(s,LIVE_TISSUES),second),MEMBERS))==2);
    assert(number(member_at(s,first,1))!=number(member_at(s,second,1)));
    drop(s); drop(p);
}
typedef struct {
    uint64_t lead,other,clock,previous;
    unsigned melody,bass;
    V *image;
} Voices;
static void check_voice(const V *cell,const V *port,const V *value,void *context) {
    (void)port; (void)value;
    Voices *v=context;
    if (number(at(cell,ENDPOINT))!=2) return;
    uint64_t id=number(at(cell,ID));
    if (!v->lead) v->lead=id;
    if (id==v->lead) {
        v->previous=v->clock;
        v->clock=number(at(v->image,CLOCK));
        if (v->melody==1) assert(v->clock-v->previous>=450);
        ++v->melody;
    } else {
        static const unsigned offsets[]={1,9,13,17,21,23};
        if (!v->other) v->other=id;
        assert(v->other==id);
        assert(v->melody==23*(v->bass/6)+offsets[v->bass%6]);
        ++v->bass;
    }
}
static void synchronization(void) {
    V *p=compile_file("examples/brilla.cell",".");
    assert(p);
    Voices voices={0};
    V *s=birth(p);
    assert(s);
    Hooks h={check_voice,NULL,&voices};
    /* Checkpoint while notes are delayed, sleeping or waiting for events. */
    for (unsigned i=0; i<10; ++i) {
        voices.image=s;
        assert(run(s,40,h)==1);
        s=restore(s);
    }
    assert(voices.melody>=46 && voices.bass>=12);
    V *cells=at(s,INSTANCES);
    assert(voices.lead!=voices.other);
    assert(number(at(at(cells,voices.other),PARENT))==voices.lead);
    drop(s); drop(p);
}
static void connector_keys(void) {
    V *p=compile_file("native/tests/connector-keys.cell",".");
    assert(p);
    V *s=birth(p);
    assert(s);
    V *owner=at(at(s,INSTANCES),1), *one=index_key(1), *byte=num(BYTE,1);
    V *first=index_key(11), *second=index_key(99), *third=index_key(12);
    assert(send_input(owner,one,first) && send_input(owner,one,second));
    assert(send_input(owner,byte,third));
    set(at(owner,INPUTS),1000,map(MAP));
    /* Snapshot the private selection before navigating it. */
    assert(run(s,5,(Hooks){0})==1);
    s=restore(s);
    owner=at(at(s,INSTANCES),1);
    assert(run(s,100,(Hooks){0})==0);
    V *reader=at(at(s,INSTANCES),2), *d=at(reader,DREAM);
    assert(number(at(d,0))==3 && number(at(d,1))==2);
    assert(number(at(d,2))==2 && equal(at(d,3),one,false) && equal(at(d,4),byte,false));
    assert(number(at(d,5))==1 && number(at(d,6))==2);
    assert(number(at(d,7))==99 && number(at(d,8))==3);
    assert(equal(get(at(owner,SIGNALS),one),second,false));
    assert(equal(get(at(owner,SIGNALS),byte),third,false));
    assert(at(at(owner,SIGNALS),1000)->domain==NIL);
    assert(!at(at(at(reader,FRAME),1),KEY_BOOK));
    drop(one); drop(byte); drop(first); drop(second); drop(third); drop(s); drop(p);
}
static void fifo_book(void) {
    V *program=compile_file("native/tests/fifo-book.cell",".");
    assert(program);
    V *s=birth(program), *owner=at(at(s,INSTANCES),1);
    V *key=index_key(1), *a=num(BYTE,11), *b=null_value(), *c=index_key(33);
    assert(send_input(owner,key,a) && send_input(owner,key,b));
    /* One turn for Owner and three for Reader. The first entry has left
       the live FIFO but still belongs to the private child level. */
    assert(run(s,4,(Hooks){0})==1);
    assert(at(at(owner,INPUTS),1)->n==1);
    s=restore(s);
    owner=at(at(s,INSTANCES),1);
    assert(send_input(owner,key,c));
    assert(run(s,100,(Hooks){0})==0);
    V *d=at(at(at(s,INSTANCES),2),DREAM), *image=at(d,2);
    assert(equal(at(d,1),a,false) && image && image->domain==MAP && image->n==2);
    assert(equal(at(image,1),a,false) && at(image,2)->domain==NIL);
    assert(at(d,3)->domain==NIL && number(at(d,4))==1 && number(at(d,5))==2);
    assert(equal(at(at(owner,SIGNALS),1),a,false));
    drop(key); drop(a); drop(b); drop(c); drop(s); drop(program);
}
static void press_key(V *s,unsigned cp,const char *expected) {
    V *port=index_key(1), *ch=num(CHAR_VALUE,cp);
    assert(device_push(s,"KEYBOARD",port,ch)==1);
    drop(port); drop(ch);
    Trace trace={0};
    assert(run(s,2000,(Hooks){observe,warning,&trace})==0);
    assert(trace.frames==(expected ? 1 : 0));
    if (expected) assert(!strcmp(trace.text,expected));
}
static void symbol_positions(void) {
    V *p=compile_file("examples/hello-cell.cell",".");
    assert(p);
    V *s=birth(p);
    assert(s);
    V *m=at(at(at(s,LIVE_TISSUES),1),MEMBERS);
    assert(COUNT(m)==5 && equal(at(m,3),at(m,4),true));
    uint64_t shared=number(at(m,3));
    V *cells=at(s,INSTANCES);
    size_t symbols=0, initial=cells->n;
    for (size_t i=0;i<cells->n;++i) if (at(VAL(cells,i),SYMBOL)) ++symbols;
    assert(symbols==4);
    Trace trace={0};
    assert(run(s,7,(Hooks){observe,warning,&trace})==1);
    s=restore(s);
    assert(run(s,2000,(Hooks){observe,warning,&trace})==0);
    assert(trace.frames==1 && !strcmp(trace.text,"Hello"));
    cells=at(s,INSTANCES);
    V *letter=at(cells,shared);
    assert(number(at(at(letter,DREAM),0))=='l');
    char *signal=numeric_text(at(at(letter,SIGNALS),1));
    char *last=numeric_text(at(at(letter,LAST),1));
    assert(!strcmp(signal,"Hel") && !strcmp(last,"Hell"));
    free(signal); free(last);
    press_key(s,'l',"Hellol");
    assert(cells->n==initial && number(at(at(at(at(s,LIVE_TISSUES),1),MEMBERS),6))==shared);
    press_key(s,8,"Hello");
    press_key(s,8,"Hell");
    press_key(s,8,"Hel");
    assert(at(cells,shared)==letter);
    press_key(s,'z',"Helz");
    uint64_t z=number(at(at(at(at(s,LIVE_TISSUES),1),MEMBERS),4));
    assert(cells->n==initial+1);
    press_key(s,8,"Hel");
    s=restore(s);
    press_key(s,'z',"Helz");
    assert(number(at(at(at(at(s,LIVE_TISSUES),1),MEMBERS),4))==z);
    press_key(s,8,"Hel"); press_key(s,8,"He"); press_key(s,8,"H"); press_key(s,8,"");
    press_key(s,8,NULL); press_key(s,'l',"l");
    assert(number(at(at(at(at(s,LIVE_TISSUES),1),MEMBERS),1))==shared);
    drop(s); drop(p);
}
static void parallel_collector(void) {
    V *p=compile_file("examples/somma.cell",".");
    assert(p);
    V *s=birth(p);
    assert(s);
    V *t=at(at(s,LIVE_TISSUES),3);
    V *end=at(at(s,INSTANCES),number(at(at(t,MEMBERS),3)));
    assert(COUNT(at(t,SOURCE))==2 && COUNT(at(t,ORDER))==2);
    assert(COUNT(at(end,INPUTS))==2);
    assert(run(s,1000,(Hooks){0})==0);
    assert(number(at(at(end,DREAM),0))==22);
    assert(number(at(at(end,SIGNALS),1))==10 && number(at(at(end,SIGNALS),2))==12);
    assert(COUNT(at(at(end,INPUTS),1))==0 && COUNT(at(at(end,INPUTS),2))==0);
    drop(s); drop(p);
}
static void kernel_connections(void) {
    V *p=compile_file("examples/ingresso-tipizzato.cell",".");
    assert(p);
    V *s=birth(p);
    assert(s && run(s,1000,(Hooks){0})==0);
    s=restore(s);
    V *edges=at(s,ROUTES), *key=num(BYTE,1);
    bool found=false;
    for (size_t i=0;i<COUNT(edges);++i) {
        V *e=VAL(edges,i);
        if (!at(e,REWIRED)) continue;
        V *receiver=get(at(s,INSTANCES),at(e,TARGET));
        assert(number(at(e,OUTPUT))==2 && equal(at(e,INPUT),key,false));
        assert(number(get(at(receiver,SIGNALS),key))==42);
        assert(at(at(receiver,SIGNALS),1)->domain==CELL_REF);
        assert(number(at(at(receiver,SIGNALS),1))==number(at(e,SOURCE)));
        found=true;
    }
    assert(found && run(s,1000,(Hooks){0})==0);
    drop(key); drop(s); drop(p);
}
static void kernel_scheduling(void) {
    V *p=compile_file("native/tests/kernel-wait.cell",".");
    assert(p);
    V *s=birth(p);
    assert(s && run(s,6,(Hooks){0})==1);
    s=restore(s);
    V *cell=at(at(s,INSTANCES),1), *fs=at(cell,FRAME), *d=at(cell,DREAM);
    assert(number(at(at(fs,1),STATUS))==WAITING && at(at(fs,1),KEY_BOOK));
    assert(run(s,100,(Hooks){0})==0);
    assert(number(at(d,1))==2 && at(d,2) && at(d,2)->domain==NIL);
    assert(number(at(at(d,3),1))==77 && !at(d,5));
    assert(number(at(d,6))==RUNNING && number(at(d,7))==RUNNING);
    assert(at(d,8) && at(d,8)->domain==NIL);
    assert(number(at(at(fs,1),STATUS))==ASLEEP && !at(at(fs,1),KEY_BOOK));
    drop(s); drop(p);
    p=compile_file("native/tests/kernel-interrupt.cell",".");
    assert(p);
    s=birth(p);
    assert(s && run(s,100,(Hooks){0})==0);
    cell=at(at(s,INSTANCES),1);
    d=at(cell,DREAM);
    assert(number(at(d,1))==2 && number(at(d,2))==ASLEEP);
    assert(number(at(d,3))==WAITING && !at(d,5));
    drop(s); drop(p);
    p=compile_file("native/tests/kernel-arrivals.cell",".");
    assert(p);
    s=birth(p);
    assert(s);
    cell=at(at(s,INSTANCES),1);
    V *port=index_key(1);
    for (unsigned i=1;i<=3;++i) {
        V *x=index_key(i*10);
        assert(send_input(cell,port,x));
        drop(x);
    }
    drop(port);
    s=restore(s);
    assert(run(s,100,(Hooks){0})==0);
    d=at(at(at(s,INSTANCES),1),DREAM);
    assert(number(at(d,1))==3 && number(at(d,2))==10);
    assert(number(at(d,3))==20 && number(at(d,4))==30);
    drop(s); drop(p);
    p=compile_file("examples/sospensione.cell",".");
    assert(p);
    s=birth(p);
    assert(s && run(s,4,(Hooks){0})==1);
    s=restore(s);
    cell=at(at(s,INSTANCES),1);
    assert(number(at(at(at(cell,FRAME),2),READY))>=60000);
    assert(run(s,200,(Hooks){0})==0);
    assert(number(at(s,CLOCK))<100 && number(at(at(cell,DREAM),1))==10);
    drop(s); drop(p);
}
static unsigned propose_clone(const V *cell,void *ctx) {
    (void)ctx;
    return number(at(cell,ID))==1 ? CLONING : 0;
}
static const V *variant(const V *cell,void *ctx) {
    assert(number(at(cell,STATUS))==FITNESS);
    return ctx;
}
static void lifecycle(void) {
    V *p=compile_file("examples/direttive-not.cell",".");
    assert(p);
    V *s=birth(p);
    assert(s && run(s,1000,(Hooks){0})==0);
    s=restore(s);
    V *c=at(at(s,INSTANCES),2);
    assert(at(at(c,DISABLED),CLONING) && at(at(c,DISABLED),FITNESS));
    assert(number(at(c,FITNESS_RUNS))==1 && number(at(c,PRIOR_STATUS))==FITNESS);
    drop(s); drop(p);

    p=compile_file("native/tests/life-policy.cell",".");
    V *mutant=compile_file("native/tests/life-mutant.cell",".");
    assert(p && mutant);
    s=birth(p); c=at(at(s,INSTANCES),1);
    CellPolicy policy={propose_clone,variant,mutant,0};
    V *one=index_key(1), *zero=index_key(0);
    assert(send_input(c,one,zero));
    assert(run_policy(s,100,(Hooks){0},&policy)==0);
    assert(at(at(c,DISABLED),CLONING) && COUNT(at(s,INSTANCES))==1);
    s=restore(s); c=at(at(s,INSTANCES),1);
    assert(send_input(c,one,one));
    assert(run_policy(s,5,(Hooks){0},&policy)==1);
    V *child=at(at(s,INSTANCES),2);
    assert(child && number(at(child,STATUS))==BIRTH && !COUNT(at(child,DISABLED)));
    assert(number(at(at(child,DREAM),1))==77 && !COUNT(at(child,SIGNALS)));
    assert(run_policy(s,100,(Hooks){0},&policy)==0);
    assert(number(at(at(child,DREAM),1))==88 && number(at(at(c,DREAM),1))==77);
    assert(at(at(c,DISABLED),FITNESS) && !COUNT(at(child,DISABLED)));
    drop(s); drop(p); drop(mutant);

    p=compile_file("native/tests/clone-input.cell",".");
    assert(p);
    V *two=index_key(2), *name=machine_string("2"), *symbol=num(CHAR_VALUE,'2'), *nil=null_value();
    V *values[]={name,two,symbol,nil};
    for (size_t j=0;j<sizeof values/sizeof *values;++j) {
        s=birth(p); c=at(at(s,INSTANCES),1);
        assert(machine_identity(s,"2"));
        assert(send_input(c,two,values[j]) && send_input(c,two,one));
        assert(run(s,100,(Hooks){0})==0);
        assert(equal(at(at(c,DREAM),1),values[j],false));
        assert(number(at(at(c,DREAM),2))==1);
        assert(COUNT(at(s,INSTANCES))==(j==0 ? 2 : 1));
        drop(s);
    }
    drop(two); drop(name); drop(symbol); drop(nil); drop(p);

    p=compile_file("native/tests/life-clone.cell",".");
    assert(p); s=birth(p); c=at(at(s,INSTANCES),1);
    V *five=index_key(5);
    assert(send_input(c,one,five) && run(s,3,(Hooks){0})==1);
    child=at(at(s,INSTANCES),2);
    assert(child && !COUNT(at(child,DISABLED)) && number(at(child,AGE))==0);
    assert(run(s,100,(Hooks){0})==0 && at(at(child,DISABLED),CLONING));
    drop(five); drop(s); drop(p);

    p=compile_file("native/tests/life-routing.cell",".");
    assert(p); s=birth(p);
    assert(run(s,500,(Hooks){0})==0);
    V *cells=at(s,INSTANCES), *received=at(at(at(cells,3),INPUTS),1);
    assert(COUNT(cells)==4 && COUNT(received)==3);
    for (size_t i=0;i<3;++i) assert(number(VAL(received,i))==i+1);
    assert(number(at(at(at(cells,4),DREAM),1))==2);
    assert(number(at(at(at(cells,2),DREAM),1))==3);
    drop(s); drop(p);

    p=compile_file("native/tests/life-handoff.cell",".");
    assert(p); s=birth(p);
    assert(run(s,500,(Hooks){0})==0);
    s=restore(s); cells=at(s,INSTANCES);
    received=at(at(at(cells,3),INPUTS),1);
    assert(at(at(cells,2),RETIRED) && COUNT(received)==2);
    assert(number(VAL(received,0))==1 && number(VAL(received,1))==2);
    assert(number(at(at(at(cells,4),DREAM),1))==2);
    drop(s); drop(p);

    p=compile_file("native/tests/life-drain.cell",".");
    assert(p); s=birth(p); c=at(at(s,INSTANCES),1);
    assert(send_input(c,one,one) && send_input(c,one,zero));
    assert(run(s,100,(Hooks){0})==0);
    s=restore(s); c=at(at(s,INSTANCES),1);
    assert(number(at(c,STATUS))==APOPTOSIS && !at(c,RETIRED));
    assert(!send_input(c,one,one) && COUNT(at(at(c,INPUTS),1))==1);
    V *out=at(at(c,OUTPUTS),2);
    assert(COUNT(out)==1 && number(VAL(out,0))==1);
    erase(out,KEY(out,0));
    assert(run(s,10,(Hooks){0})==0 && at(c,RETIRED));
    drop(s); drop(p); drop(one); drop(zero);

    p=compile_file("native/tests/life-idle.cell",".");
    assert(p); s=birth(p);
    CellPolicy idle={NULL,NULL,NULL,5};
    assert(run_policy(s,100,(Hooks){0},&idle)==0);
    assert(at(at(at(s,INSTANCES),1),RETIRED) && !at(at(at(s,INSTANCES),2),RETIRED));
    drop(s); drop(p);
}
static void bootstrap_examples(void) {
    V *p=compile_file("examples/contatore.cell","."), *s=birth(p);
    assert(p && s && run(s,100,(Hooks){0})==0);
    V *c=at(at(s,INSTANCES),1), *one=index_key(1);
    assert(number(at(at(c,DREAM),0))==1 && number(at(at(c,LAST),1))==0);
    assert(send_input(c,one,one) && run(s,100,(Hooks){0})==0);
    assert(number(at(at(c,DREAM),0))==2 && number(at(at(c,LAST),1))==1);
    drop(s); drop(p);
    p=compile_file("examples/fattoriale.cell","."); s=birth(p);
    assert(p && s && run(s,100,(Hooks){0})==0);
    const unsigned input[]={0,3,4,4,5,10}, answer[]={1,6,24,24,120,3628800};
    for (size_t i=0;i<sizeof input/sizeof *input;i++) {
        V *x=index_key(input[i]);
        assert(device_push(s,"NATURAL",one,x)==1);
        assert(run(s,200,(Hooks){0})==0);
        c=at(at(s,INSTANCES),1);
        assert(number(at(at(c,LAST),1))==answer[i]);
        assert(number(get(at(c,DREAM),x))==answer[i]);
        drop(x);
    }
    drop(s); drop(p);
    p=compile_file("library/Time.cell","."); s=birth(p);
    assert(p && s);
    const long long dates[]={1774745999000LL,1774746000000LL,1792889999000LL,1792890000000LL};
    const char *clock[]={"01:59:59 CET","03:00:00 CEST","02:59:59 CEST","02:00:00 CET"};
    for (unsigned i=0;i<4;i++) {
        c=at(at(s,INSTANCES),1);
        V *request=map(MAP), *text=num(CHANNEL,65546);
        put(request,num(CHANNEL,65536),cell_time(dates[i]));
        put(request,num(CHANNEL,65540),machine_string("Europe/Rome"));
        assert(send_input(c,one,request) && run(s,300,(Hooks){0})>=0);
        V *response=at(at(c,LAST),1);
        assert(get(response,text));
        char *actual=device_text(get(response,text));
        if (strcmp(actual,clock[i])) fprintf(stderr,"CIVIL %s expected %s\n",actual,clock[i]);
        assert(!strcmp(actual,clock[i]));
        free(actual); drop(text); drop(request);
    }
    drop(one); drop(s); drop(p);
}
static void sequence_dream(void) {
    V *p=compile_file("native/tests/sequence-dream.cell","."), *s=birth(p);
    V *one=index_key(1), *key=num(CHANNEL,DREAM_MODEL);
    assert(p && s && dream_tolerance(s,0));
    for (unsigned i=3;i<=4;i++) {
        V *x=index_key(i);
        assert(device_push(s,"NATURAL",one,x)==1); drop(x);
    }
    assert(run(s,200,(Hooks){0})==0);
    s=restore(s);
    V *memory=at(s,TISSUE_MEMORY);
    bool inner=false,outer=false;
    for (size_t i=0;i<COUNT(memory);i++) {
        V *rows=at(get(VAL(memory,i),key),DREAM);
        if (number(at(rows,3))==9 && number(at(rows,4))==16) inner=true;
        if (number(at(rows,3))==81 && number(at(rows,4))==256) outer=true;
    }
    assert(inner && outer);
    drop(one); drop(key); drop(s); drop(p);
}
static void live_network_selection(void) {
    V *p=compile_file("examples/fitness-live.cell","."), *s=birth(p), *one=index_key(1);
    assert(p && s && run(s,500,(Hooks){0})==0);
    uint64_t links=COUNT(at(s,ROUTES));
    for (unsigned i=1;i<=10;i++) {
        V *x=index_key(i);
        assert(device_push(s,"NATURAL",one,x)==1); drop(x);
        V *sample=network_begin(s), *cells=at(s,INSTANCES);
        V *receiver=at(cells,3), *queue=at(at(receiver,INPUTS),1);
        Trace real={0};
        assert(network_run(s,500,(Hooks){observe,warning,&real},sample)==0);
        assert(real.frames==1 && atoi(real.text)==(int)i+10);
        V *before=copy(at(at(cells,4),DREAM));
        assert(network_finish(s,sample)==(i==2 ? 3u : 0u));
        assert(equal(before,at(at(cells,4),DREAM),true)); drop(before);
        assert(get(cells,at(receiver,ID))==receiver && at(at(receiver,INPUTS),1)==queue);
        assert(COUNT(at(s,ROUTES))==links-(i>=2));
        if (i==3) s=restore(s);
    }
    assert(number(at(at(s,LIVE_FITNESS),9))==3);
    drop(s); s=birth(p);
    assert(run(s,500,(Hooks){0})==0);
    V *held=map(MAP);
    set(held,1,index_key(55)); set(at(at(at(s,INSTANCES),3),OUTPUTS),90,copy(held));
    assert(device_push(s,"NATURAL",one,one)==1 && !network_begin(s));
    assert(equal(at(at(at(at(s,INSTANCES),3),OUTPUTS),90),held,true));
    drop(held); drop(s); drop(one); drop(p);
}

static void network_selection(void) {
    for (int window=0;window<2;++window) {
        V *p=compile_file(window ? "native/tests/network-window.cell" : "examples/fitness-rete.cell",".");
        V *s=birth(p), *original=copy(s), *report=map(MAP);
        assert(p && s && !network_variant(s,1,NULL));
        V *selected=network_variant(s,10000,report);
        assert(equal(s,original,true));
        if (window) {
            /* The first predicate is false again when the second turns true.
               A single AND would strand the consumer. */
            assert(!selected && number(at(report,2))==1 && !number(at(report,1)));
        } else {
            assert(selected && number(at(report,1))==3 && number(at(report,2))==3);
            assert(number(at(at(report,3),1))==4 && number(at(at(report,4),1))==3);
            assert(number(at(at(report,3),2))==2 && number(at(at(report,4),2))==1);
            assert(!number(at(selected,CLOCK)));
            selected=restore(selected);
        }
        Trace t={0};
        V *live=selected ? selected : s;
        assert(run(live,500,(Hooks){observe,warning,&t})==0);
        assert(t.frames==1 && !strcmp(t.text,"42") && !t.alarms);
        assert(!network_variant(live,10000,NULL));
        drop(selected); drop(report); drop(original); drop(s); drop(p);
    }
}

static void automatic_effects(void) {
    V *p=compile_file("native/tests/fitness-effects.cell","."), *one=index_key(1);
    assert(p);
    for (int veto=0;veto<=1;++veto) {
        V *s=birth(p), *c=at(at(s,INSTANCES),1);
        V *original=copy(at(c,KERNELS));
        if (veto) set(at(c,DISABLED),FITNESS,index_key(1));
        for (int n=10;n<=12;++n) {
            V *x=index_key(n);
            Trace t={0};
            assert(device_push(s,"NATURAL",one,x)==1);
            assert(run(s,500,(Hooks){observe,warning,&t})==0);
            assert(t.frames==1 && atoi(t.text)==7*n);
            drop(x);
        }
        assert(equal(original,at(c,KERNELS),true));
        assert(COUNT(at(c,REPLICAS))==2);
        V *child=get(at(s,INSTANCES),at(at(c,REPLICAS),2));
        assert(child && equal(at(child,KERNELS),original,true)==(veto!=0));
        assert((at(c,EVOLUTION)==NULL)==(veto!=0));
        drop(original); drop(s);
    }
    drop(one); drop(p);
}
static void concurrent_fitness(void) {
    V *p=compile_file("examples/fitness-concorrente.cell","."), *winner=NULL;
    assert(p);
    for (int pass=0;pass<2;++pass) {
        V *s=birth(p), *c=at(at(s,INSTANCES),2);
        if (winner) set(c,KERNELS,copy(winner));
        V *original=copy(at(c,KERNELS));
        Trace t={0};
        assert(run(s,500,(Hooks){observe,warning,&t})==0);
        assert(t.frames==1 && !strcmp(t.text,"42") && !t.alarms);
        assert(equal(at(c,KERNELS),original,true));
        assert(number(at(at(c,DREAM),1))==42 && number(at(at(c,DREAM),2))==43);
        V *key=num(BYTE,1), *routes=at(s,ROUTES);
        size_t found=0;
        for (size_t j=0;j<COUNT(routes);++j) {
            V *edge=VAL(routes,j);
            if (at(edge,REWIRED) && number(at(edge,TARGET))==2 && equal(at(edge,INPUT),key,false)) {
                assert(number(at(edge,SOURCE))==1 && number(at(edge,OUTPUT))==2);
                ++found;
            }
        }
        assert(found==1 && number(get(at(c,SIGNALS),key))==42);
        if (!pass) {
            V *report=at(c,EVOLUTION), *child=at(at(s,INSTANCES),number(at(s,NEXT_ID))-1);
            assert(number(at(report,4)) && number(at(report,13))==2 && number(at(report,14))==10);
            assert(number(at(report,2))==number(at(report,3)) && number(at(report,8))<number(at(report,7)));
            assert(COUNT(at(child,ANCESTRY))==1 && !COUNT(get(at(child,INPUTS),key)));
            winner=copy(at(child,KERNELS));
            assert(COUNT(winner)==2);
            for (size_t j=0;j<2;++j) {
                assert(equal(KEY(original,j),KEY(winner,j),true));
                assert(!equal(VAL(original,j),VAL(winner,j),true));
            }
        } else assert(!at(c,EVOLUTION));
        drop(key); drop(original); drop(s);
    }
    drop(winner); drop(p);
}

static void kernel_variants(void) {
    V *p=compile_file("examples/fitness.cell","."), *s=birth(p);
    V *one=index_key(1), *ten=index_key(10), *eleven=index_key(11);
    assert(p && s && dream_tolerance(s,0));
    V *c=at(at(s,INSTANCES),1), *original=copy(at(c,KERNELS));
    V *held=map(MAP);
    set(held,1,index_key(55));
    set(at(c,OUTPUTS),90,copy(held));
    for (int i=0;i<2;++i) {
        assert(device_push(s,"NATURAL",one,ten)==1 && run(s,300,(Hooks){0})==0);
        assert(number(at(at(c,LAST),1))==120);
    }
    V *r=at(c,EVOLUTION), *child=at(at(s,INSTANCES),number(at(s,NEXT_ID))-1);
    assert(r && number(at(r,4)) && number(at(r,11))>=3 && number(at(r,12))>0);
    assert(number(at(r,3))<number(at(r,2)) && number(at(r,8))<number(at(r,7)));
    assert(number(at(r,10))<number(at(r,9)) && at(r,5) && at(r,6));
    assert(equal(at(at(c,OUTPUTS),90),held,true) && equal(original,at(c,KERNELS),true));
    assert(child!=c && COUNT(VAL(at(child,KERNELS),0))==8);
    assert(send_input(child,one,eleven) && run(s,300,(Hooks){0})==0);
    assert(number(at(at(child,LAST),1))==132);
    drop(held); drop(original); drop(one); drop(ten); drop(eleven); drop(s); drop(p);
}
static void adaptive_dream(void) {
    V *p=compile_file("examples/fattoriale.cell","."), *s=birth(p);
    V *one=index_key(1), *four=index_key(4), *ten=index_key(10);
    assert(p && s && !dream_tolerance(s,-1) && !dream_tolerance(s,1.1));
    assert(dream_tolerance(s,1));
    assert(device_push(s,"NATURAL",one,four)==1);
    V *c=at(at(s,INSTANCES),1);
    for (unsigned i=0;i<50 && !at(at(c,LAST),1);i++) assert(run(s,1,(Hooks){0})>=0);
    assert(number(at(at(c,LAST),1))==6 && !at(at(c,DREAM),4));
    s=restore(s); c=at(at(s,INSTANCES),1);
    assert(run(s,200,(Hooks){0})==0);
    V *stats=at(c,DREAM_MODEL);
    assert(number(at(stats,DREAM_ANTICIPATED))==1 && number(at(stats,DREAM_CHECKS))==1);
    assert(!number(at(stats,DREAM_CORRECT)) && number(at(at(c,DREAM),4))==24);
    assert(number(at(at(c,LAST),1))==6);
    assert(number(preferred(at(c,EXPERIENCES),one,at(c,SIGNALS)))==24);
    assert(device_push(s,"NATURAL",one,four)==1 && run(s,200,(Hooks){0})==0);
    assert(number(at(at(c,LAST),1))==24 && number(at(stats,DREAM_HITS))==1);
    V *frozen=copy(stats);
    assert(run(s,200,(Hooks){0})==0 && equal(stats,frozen,true)); drop(frozen);
    drop(s);
    for (int bad=0;bad<=1;bad++) {
        s=birth(p); c=at(at(s,INSTANCES),1);
        assert(dream_tolerance(s,0));
        if (bad) set(at(c,DREAM),3,index_key(99));
        V *original=copy(at(c,KERNELS));
        for (int i=0;i<2;i++) {
            assert(device_push(s,"NATURAL",one,ten)==1 && run(s,300,(Hooks){0})==0);
            assert(number(at(at(c,LAST),1))==3628800);
        }
        V *child=at(at(s,INSTANCES),number(at(s,NEXT_ID))-1), *report=at(c,EVOLUTION);
        assert(child!=c && report && number(at(report,4))==(uint64_t)!bad);
        assert(equal(original,at(c,KERNELS),true) && equal(original,at(child,KERNELS),true)==(bad!=0));
        if (!bad) {
            assert(number(at(report,1))==2 && number(at(report,3))<number(at(report,2)));
            assert(COUNT(at(child,ANCESTRY))==1);
            assert(equal(at(c,DREAM_MODEL),at(child,DREAM_MODEL),true));
            assert(send_input(child,one,four) && run(s,300,(Hooks){0})==0);
            assert(number(at(at(child,LAST),1))==24 && !at(at(c,DREAM),4));
            assert(number(at(at(c,DREAM_MODEL),DREAM_COMPUTED))==1);
        }
        drop(original); drop(s);
    }
    drop(p); drop(one); drop(four); drop(ten);
}
int main(void) {
    adaptive_dream();
    kernel_variants();
    concurrent_fitness();
    automatic_effects();
    network_selection();
    live_network_selection();
    sequence_dream();
    bootstrap_examples();
    lifecycle();
    kernel_scheduling();
    kernel_connections();
    symbol_positions();
    parallel_collector();
    fifo_book();
    connector_keys();
    synchronization();
    transport();
    growth();
    dictionary_shape(); codec(); numeric_domains(); machine(); kernel_anomaly(); library();
    puts("CELL/1: codec, domains, shared references, snapshots, clones and anomalies OK");
    return 0;
}
