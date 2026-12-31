/* Epigenetic state uses ordinary CELL/1 dictionaries. The centres are the
   verified Dream rows themselves; elapsed wall time never changes a weight. */
#include <math.h>

bool dream_tolerance(V *s,double tolerance) {
    if (!s || s->domain!=STATE_IMAGE || !isfinite(tolerance) || tolerance<0 || tolerance>1) return false;
    char digits[48]; snprintf(digits,sizeof digits,"%.17g",tolerance);
    V *value=numeric_literal(digits);
    if (!value) return false;
    set(s,DREAM_TOLERANCE,value);
    return true;
}
static double real_number(const V *x) {
    if (!x || x->domain!=NUMBER || x->dict || x->anomaly) return NAN;
    char *text=numeric_text(x), *end;
    double v=strtod(text,&end);
    bool ok=end!=text && !*end && isfinite(v);
    free(text);
    return ok ? v : NAN;
}
static bool centre(double x) { return fabs(x)<=9007199254740991. && trunc(x)==x; }
static V *model(V *cell) {
    if (!at(cell,DREAM_MODEL)) set(cell,DREAM_MODEL,map(MAP));
    return at(cell,DREAM_MODEL);
}
static void increment(V *stats,int field) {
    set(stats,field,index_key(number(at(stats,field))+1));
}
static bool register_arg(const V *v) {
    return opcode(v)==REG && COUNT(arguments(v))==1 && at(arguments(v),1)->domain==NUMBER;
}
static bool pure_operand(const V *x) {
    if (!x || anomalous(x)) return false;
    if (!x->dict) return true;
    if (register_arg(x)) return true;
    if (opcode(x)!=CAST) return false;
    V *args=arguments(x);
    for (size_t j=0;j<COUNT(args);++j) if (!pure_operand(VAL(args,j))) return false;
    return true;
}
/* Never bypass guards, additional reads, effects or a second Kernel. */
static bool pure_code(const V *code) {
    if (COUNT(code)<3 || code->anomaly || opcode(VAL(code,0))!=LEARN ||
        opcode(VAL(code,1))!=READ_REG) return false;
    V *in=at(arguments(VAL(code,1)),1), *end=VAL(code,code->n-1);
    V *out=at(arguments(end),1), *port=at(arguments(out),1);
    if (opcode(in)!=INPUT || COUNT(arguments(in)) || opcode(end)!=SET ||
        opcode(out)!=OUTPUT || COUNT(arguments(out))!=1 || !port || port->domain!=NUMBER ||
        number(port)!=1 || !register_arg(at(arguments(end),2))) return false;
    for (size_t i=2;i+1<code->n;i++) {
        V *ins=VAL(code,i), *args=arguments(ins);
        uint64_t op=opcode(ins);
        if (!(op>=ADD_REGISTER && op<=MULTIPLY_REG) &&
            !(((op>=ADD && op<=ROL) || (op>=EQ && op<=LE) || (op>=BIT_AND && op<=CONJ)) &&
              register_arg(at(args,1)))) return false;
        for (size_t j=0;j<COUNT(args);j++) if (!pure_operand(VAL(args,j))) return false;
    }
    return true;
}
typedef struct { const V *answer; double score; } Activation;
static const V *forecast(V *cell,const V *input,double *confidence_out) {
    double x=real_number(input);
    if (!centre(x)) return NULL;
    V *dream=at(cell,DREAM), *stats=model(cell);
    Activation *labels=allocate((dream->n+1)*sizeof *labels);
    size_t n=0;
    double peak=0,total=0;
    for (size_t i=0;i<dream->n;i++) {
        V *key=KEY(dream,i), *answer=VAL(dream,i);
        double y=real_number(key);
        if (!centre(y) || !answer->domain || anomalous(answer) || get(at(cell,WEIGHTS),key)) continue;
        double distance=x-y, weight=exp(-0.5*distance*distance);
        if (!(weight>0)) continue;
        size_t j=0;
        while (j<n && !equal(labels[j].answer,answer,false)) ++j;
        if (j==n) labels[n++]=(Activation){answer,0};
        labels[j].score+=weight;
        total+=weight;
        if (weight>peak) peak=weight;
    }
    const V *answer=NULL;
    double best=0;
    for (size_t j=0;j<n;j++) if (labels[j].score>best) {
        best=labels[j].score; answer=labels[j].answer;
    }
    free(labels);
    if (answer) *confidence_out=peak*(best/total)*
        ((number(at(stats,DREAM_CORRECT))+1.)/(number(at(stats,DREAM_CHECKS))+2.));
    return answer;
}
static void begin_sample(Context *ctx,const V *input) {
    V *cell=ctx->cell, *f=ctx->frame;
    if (COUNT(at(cell,KERNELS))!=1 || !pure_code(ctx->code)) return;
    if (!input->domain) { set(f,CURSOR,index_key(ctx->code->n)); return; }
    if (anomalous(input)) return;
    V *stats=model(cell), *dream=at(cell,DREAM), *answer=get(dream,input);
    V *sample=map(MAP);
    set(sample,1,copy(input)); set(sample,4,copy(at(ctx->s,CLOCK)));
    set(f,LEARNING,sample);
    if (answer && answer->domain && !anomalous(answer) && !get(at(cell,WEIGHTS),input)) {
        increment(stats,DREAM_HITS);
        V *port=index_key(1); publish(ctx,port,answer); drop(port);
        set(cell,ASSESSMENT,copy(sample));
        set(f,CURSOR,index_key(ctx->code->n)); set(f,LEARNING,index_key(0));
        return;
    }
    double confidence=0;
    const V *guess=forecast(cell,input,&confidence);
    if (!guess) return;
    set(sample,2,copy(guess));
    char text[48]; snprintf(text,sizeof text,"%.17g",confidence);
    set(sample,6,numeric_literal(text));
    double tolerance=real_number(at(ctx->s,DREAM_TOLERANCE));
    if (tolerance>0 && tolerance<=1 && confidence>=1-tolerance) {
        set(sample,3,index_key(1));
        increment(stats,DREAM_ANTICIPATED);
        V *port=index_key(1); publish(ctx,port,at(sample,2)); drop(port);
    }
}
static bool finish_sample(Context *ctx,V *port,const V *value) {
    V *cell=ctx->cell, *f=ctx->frame, *sample=at(f,LEARNING), *input=at(sample,1);
    if (!input) return false;
    V *stats=model(cell), *guess=at(sample,2);
    bool sent=number(at(sample,3))!=0;
    bool clean=value && value->domain && !anomalous(value) && !anomalous(ctx->code);
    increment(stats,DREAM_COMPUTED);
    if (guess) {
        increment(stats,DREAM_CHECKS);
        if (clean && equal(guess,value,false)) increment(stats,DREAM_CORRECT);
        set(sample,5,copy(value)); set(stats,DREAM_LAST,copy(sample));
    }
    if (clean) {
        if (at(cell,WEIGHTS)) erase(at(cell,WEIGHTS),input);
        put(at(cell,DREAM),copy(input),copy(value));
        set(cell,ASSESSMENT,copy(sample));
    }
    if (sent) record_sample(at(cell,EXPERIENCES),port,at(cell,SIGNALS),value,!clean);
    return sent;
}
