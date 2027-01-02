#include "cell.h"
#include <ctype.h>
#include <errno.h>
#include <stdlib.h>
#include <string.h>

#define MAX_NAMES 512
#define WORD 96
typedef struct { char name[WORD]; uint64_t id; bool used, defined, observed, standalone; } Symbol;
typedef struct { Symbol s[MAX_NAMES]; size_t n; } Table;
typedef struct {
    Table cells, tissues, labels, constants;
    V *program;
    const char *root;
    char directory[1024];
    bool error;
} Unit;
typedef struct {
    Unit *u;
    const char *path, *p;
    char word[10001];
    size_t line, depth, previous;
    bool subscript;
} Parser;
static bool is(Parser *p, const char *s) { return !strcmp(p->word,s); }
static void error(Parser *p, const char *why) {
    if (!p->u->error) fprintf(stderr,"%s:%zu: %s (%s)\n",p->path,p->line,why,p->word);
    p->u->error = true;
    p->word[0] = 0;
}
static void next(Parser *p) {
    bool operand=is(p,"JSON") || is(p,"CLONE") || is(p,"=") || is(p,"==") || is(p,"!=") || is(p,"(") || is(p,",") || is(p,"[");
    p->previous=p->line;
    p->word[0]=0;
    if (p->u->error) return;
    for (;;) {
        while (isspace((unsigned char)*p->p)) if (*p->p++=='\n') ++p->line;
        if (*p->p!='\'' || (operand && p->line==p->previous)) break;
        while (*p->p && *p->p!='\n') ++p->p;
    }
    const char *start=p->p;
    if (!*start) return;
    if (isdigit((unsigned char)*start) || (*start=='-' && isdigit((unsigned char)start[1]))) {
        const char *q=start+(*start=='-');
        while (isdigit((unsigned char)*q)) ++q;
        if (*q=='.' && isdigit((unsigned char)q[1])) {
            ++q;
            while (isdigit((unsigned char)*q)) ++q;
        }
        if (*q=='e' || *q=='E') {
            ++q;
            if (*q=='-' || *q=='+') ++q;
            while (isdigit((unsigned char)*q)) ++q;
        }
        while (isalnum((unsigned char)*q) || *q=='_') ++q;
        p->p=q;
    } else if (isalnum((unsigned char)*start) || *start=='_') {
        while (isalnum((unsigned char)*p->p) || *p->p=='_' ||
            (*p->p=='-' && isalpha((unsigned char)p->p[1]))) ++p->p;
    } else {
        ++p->p;
        if ((strchr("!<>=",*start) && *p->p=='=') || (*start=='.' && *p->p=='.')) ++p->p;
    }
    size_t n=(size_t)(p->p-start);
    if (n>=sizeof p->word) { error(p,"token troppo lungo"); return; }
    memcpy(p->word,start,n); p->word[n]=0;
}
static bool take(Parser *p, const char *s) {
    if (!is(p,s)) return false;
    next(p);
    return true;
}
static void need(Parser *p, const char *s) { if (!take(p,s)) error(p,s); }
static Symbol *find(Table *table, const char *s) {
    for (size_t i=0; i<table->n; ++i)
        if (!strcmp(table->s[i].name,s)) return &table->s[i];
    return NULL;
}
/* A numeric label and constants of the same value designate the same
   tissue. Keep the first spelling for module lookup, never as a wire ID. */
static bool tissue_index(Unit *u,const char *name,uint64_t *value) {
    Symbol *c=find(&u->constants,name);
    if (c) { *value=c->id; return true; }
    if (!*name || strspn(name,"0123456789")!=strlen(name)) return false;
    errno=0;
    *value=strtoull(name,NULL,10);
    return errno==0;
}
static Symbol *intern(Parser *p, Table *t, const char *s) {
    Symbol *x=find(t,s);
    if (x) return x;
    uint64_t index,other;
    if (t==&p->u->tissues && tissue_index(p->u,s,&index)) {
        for (size_t i=0;i<t->n;++i)
            if (tissue_index(p->u,t->s[i].name,&other) && index==other) return &t->s[i];
    }
    if (strlen(s)>=WORD || t->n==MAX_NAMES || !s[0] || (!isalnum((unsigned char)s[0]) && *s!='_' && strcmp(s,"+"))) {
        error(p,"etichetta non valida o limite simboli"); return t->s;
    }
    x=&t->s[t->n++];
    memcpy(x->name,s,strlen(s)+1); x->id=t->n;
    return x;
}
static uint64_t literal(Parser *p) {
    char *end;
    errno=0;
    uint64_t n=strtoull(p->word,&end,10);
    if (errno || *end || !*p->word) error(p,"intero fuori intervallo");
    next(p);
    return n;
}
typedef struct { const char *name; int id; } Token;
static int match(Parser *p, const Token *t) {
    for (; t->name; ++t) if (take(p,t->name)) return t->id;
    return 0;
}
static const Token states[]={
    {"BIRTH",BIRTH},{"RUNNING",RUNNING},{"SLEEP",ASLEEP},{"WAITING",WAITING},
    {"CLONING",CLONING},{"MIGRATION",MIGRATION},{"FITNESS",FITNESS},
    {"APOPTOSIS",APOPTOSIS},{NULL,0}
};
static const Token refs[]={
    {"DREAM",MEM},{"INPUT",INPUT},{"OUTPUT",OUTPUT},{"SIGNAL",SIGNAL},
    {"KERNEL",KERNEL},{"KERNELID",KERNELID},{"CELL",CELL_VALUE},{"CELLID",CELLID},{"PARENTID",PARENTID},
    {"TIME",TIME_NOW},{"AGE",AGE_OF},{"MACHINE",MACHINE_NAME},{"VERSION",MACHINE_VERSION},{"@",REG},{NULL,0}
};
static const Token functions[]={
    {"ANOMALY",ANOMALY},{"AVAILABLE",AVAILABLE},{"DOMAIN",DOMAIN},
    {"EXISTS",EXISTS},{"SIZE",SIZE_OF},{NULL,0}
};
static V *op(uint64_t id, V *args) {
    V *v=map(REFERENCE);
    put(v,num(PRIMITIVE,id),args);
    return v;
}
static V *expression(Parser *p);
static V *subscript(Parser *p) {
    bool outer=p->subscript; p->subscript=true;
    V *key=expression(p);
    p->subscript=outer; return key;
}
/* The selector belongs to the reference, not to the FIFO index. */
static V *connector_ref(Parser *p,int side,bool collection) {
    V *owner=NULL, *indices=map(MAP);
    bool local=false;
    if (take(p,"(")) {
        if (is(p,"CELLID") || is(p,"PARENTID") || is(p,"DREAM") || is(p,"@") ||
            strspn(p->word,"0123456789")==strlen(p->word)) {
            owner=expression(p);
        } else {
            Symbol *name=intern(p,&p->u->tissues,p->word);
            name->used=true; name->observed=true;
            owner=num(TISSUE_REF,name->id); next(p);
        }
        need(p,")");
    }
    if (!owner && (isalnum((unsigned char)p->word[0]) || p->word[0]=='_') &&
        !is(p,"FILTER") && !is(p,"ORDER") && !is(p,"AND") && !is(p,"OR")) {
        owner=isdigit((unsigned char)p->word[0]) ? numeric_literal(p->word) : num(CHANNEL,intern(p,&p->u->labels,p->word)->id);
        next(p); local=true;
    }
    {
        while (take(p,"[")) { append(indices,subscript(p)); need(p,"]"); }
        if (!collection && !indices->n) append(indices,index_key(1));
    }
    V *ref=op(side,indices);
    if (!owner) return ref;
    V *args=map(MAP);
    append(args,owner); append(args,ref);
    return op(local ? LOCAL_PORT : PORT_OF,args);
}
static V *kernel_target(Parser *p) {
    need(p,"KERNEL"); need(p,"[");
    V *args=map(MAP);
    append(args,expression(p)); need(p,"]");
    return op(KERNEL,args);
}
static V *instruction(Parser *p);
static V *system_field(const char *name) {
    for (unsigned i=0;cell_fields[i];++i)
        if (!strcmp(cell_fields[i],name)) return num(CHANNEL,65536+i);
    return NULL;
}
#include "json.inc"

static V *primary(Parser *p) {
    if (p->subscript) {
        V *field=system_field(p->word);
        if (field) { next(p); return field; }
    }
    if (take(p,"RNA")) {
        V *params=map(MAP);
        if (take(p,"(")) { append(params,expression(p)); need(p,")"); }
        return op(RNA_VALUE,params);
    }
    if (is(p,"JSON") || is(p,"{") || is(p,"[") || is(p,"\"")) return json_data(p);
    if (is(p,"STATE") || is(p,"PREVIOUS") || is(p,"NEXT")) {
        int state=take(p,"PREVIOUS") ? PREV_STATE : take(p,"NEXT") ? NEXT_STATE : STATE;
        need(p,"STATE");
        V *args=map(MAP);
        if (take(p,"(")) { append(args,kernel_target(p)); need(p,")"); }
        return op(state,args);
    }
    if (p->u->error || !p->word[0]) { error(p,"operando"); return null_value(); }
    if (take(p,"FOR")) {
        static const Token fields[]={{"KEY",BOOK_KEY},{"VALUE",BOOK_VALUE},{"COUNT",BOOK_COUNT},
                                      {"POSITION",BOOK_POSITION},{NULL,0}};
        int field=match(p,fields);
        V *path=map(MAP);
        if (field==BOOK_VALUE) while (take(p,"[")) { append(path,subscript(p)); need(p,"]"); }
        return op(field ? field : KEY_SET,path);
    }
    if (is(p,"'")) {
        const unsigned char *q=(const unsigned char *)p->p;
        V *text=map(STREAM_VALUE);
        while (*q && *q!='\'' && *q!='\n') {
            V *ch=cell_character(&q);
            if (!ch) { error(p,"simbolo UTF-8"); break; }
            append(text,ch);
        }
        if (*q!='\'') error(p,"stringa non terminata");
        else { p->p=(const char *)q+1; next(p); }
        return text;
    }
    if (take(p,"STREAM")) return num(DOMAIN_ID,STREAM_VALUE);
    if (take(p,"ADDRESS")) {
        V *args=map(MAP);
        if (take(p,"(")) {
            bool input=take(p,"INPUT");
            if (!input) need(p,"OUTPUT");
            append(args,connector_ref(p,input ? INPUT : OUTPUT,false));
            need(p,")");
        }
        return op(ADDRESS_OF,args);
    }
    if (is(p,"FIFO") || is(p,"DREAM")) {
        Parser test=*p;
        bool fifo=take(&test,"FIFO");
        if (!fifo) next(&test);
        if (take(&test,"(")) {
            *p=test; V *source=map(MAP); append(source,expression(p)); need(p,")");
            return op(fifo ? TO_FIFO : TO_DREAM,source);
        }
        if (fifo || !is(&test,"[")) { *p=test; return num(DOMAIN_ID,fifo ? FIFO_VALUE : MAP); }
    }
    int id=match(p,refs);
    if (id==INPUT || id==OUTPUT || id==SIGNAL) return connector_ref(p,id,false);
    V *args=map(MAP);
    if (!id) {
        id=match(p,functions);
        if (id) {
            need(p,"("); append(args,expression(p)); need(p,")");
        } else {
            drop(args);
            if (take(p,"NULL")) return null_value();
            if (take(p,"BACKSPACE")) return num(CHAR_VALUE,8);
            if (take(p,"OFF")) return blob(BRIDGE_TEXT,"OFF",3);
            int state=match(p,states);
            if (state) return index_key(state);
            if (take(p,"TRUE")) return num(BOOL_VALUE,1);
            if (take(p,"FALSE")) return num(BOOL_VALUE,0);
            if (take(p,"CELL_CODE") || take(p,"CELLCODE")) return num(DOMAIN_ID,CODE);
            int type=numeric_domain(p->word);
            if (type) {
                next(p);
                if (!is(p,"(")) return num(DOMAIN_ID,type);
                V *left=NULL, *right=NULL;
                const char *raw=p->p;
                while (isspace((unsigned char)*raw)) ++raw;
                if (type==CHAR_VALUE && *raw=='\'') {
                    ++raw;
                    if (!*raw) { error(p,"CHAR incompleto"); return null_value(); }
                    unsigned cp=(unsigned char)*raw++;
                    int count=cp<128?0:cp<224?1:cp<240?2:3;
                    if (count) cp&=(1u<<(6-count))-1;
                    for (int j=0;j<count;++j) {
                        if (((unsigned char)*raw&192)!=128) { error(p,"CHAR UTF-8"); break; }
                        cp=(cp<<6)|(*raw++&63);
                    }
                    if (*raw!='\'') error(p,"CHAR");
                    else { p->p=raw+1; next(p); }
                    left=index_key(cp);
                } else {
                    next(p); left=expression(p);
                    if (take(p,",")) right=expression(p);
                }
                need(p,")");
                if ((type==COMPLEX_VALUE && !right) ||
                    (right && type!=COMPLEX_VALUE && type!=RATIONAL)) error(p,"componenti del dominio");
                if (!left->dict && (!right || !right->dict)) {
                    V *v=numeric_op(CAST,left,right,type);
                    drop(left); drop(right); return v;
                }
                V *params=map(MAP);
                append(params,num(DOMAIN_ID,type)); append(params,left);
                if (right) append(params,right);
                return op(CAST,params);
            }
            if (isdigit((unsigned char)p->word[0]) || p->word[0]=='-') {
                V *v=numeric_literal(p->word);
                if (v) { next(p); return v; }
                if (p->word[0]=='-' || strspn(p->word,"0123456789.")==strlen(p->word)) error(p,"numero invalido");
            }
            Symbol *s=find(&p->u->constants,p->word);
            if (s) { next(p); return index_key(s->id); }
            /* A symbolic key is local to this compilation, not a string. */
            if (p->depth<2) error(p,"operando sconosciuto");
            s=intern(p,&p->u->labels,p->word);
            next(p);
            return num(CHANNEL,s->id);
        }
    }
    if (id==REG) { append(args,index_key(intern(p,&p->u->labels,p->word)->id)); next(p); }
    if ((id==MACHINE_NAME || id==MACHINE_VERSION) && is(p,"[")) error(p,"proprieta Machine non disponibile");
    while (take(p,"[")) { append(args,subscript(p)); need(p,"]"); }
    if (!args->n && id==SIGNAL) append(args,index_key(1));
    return op(id,args);
}
static V *expression(Parser *p) {
    if (++p->depth>32) error(p,"espressione troppo profonda");
    V *v=primary(p);
    --p->depth;
    return v;
}
static V *condition(Parser *p) {
    if (take(p,"(")) {
        if (++p->depth>24) error(p,"condizione troppo profonda");
        V *test=condition(p); need(p,")"); --p->depth; return test;
    }
    static const Token tests[]={{"==",EQ},{"!=",NE},{">",GT},{"<",LT},{">=",GE},{"<=",LE},{NULL,0}};
    V *args=map(MAP);
    append(args,expression(p));
    int id=match(p,tests);
    if (!id) error(p,"confronto");
    append(args,expression(p));
    V *v=op(id,args);
    if (is(p,"AND") || is(p,"OR")) {
        int join=is(p,"AND") ? AND_OP : OR_OP;
        next(p);
        if (++p->depth>24) error(p,"condizione troppo profonda");
        args=map(MAP); append(args,v); append(args,condition(p));
        --p->depth;
        v=op(join,args);
    }
    return v;
}
/* ORDER clauses refer to the current candidate, never to an arbitrary
   Kernel statement. Each term is an expression and its direction. */
static void book_order(Parser *p,V *args) {
    static const Token directions[]={{"ASC",1},{"DESC",2},{"MIDDLE",3},{NULL,0}};
    static const Token functions_order[]={{"ABS",ABS_VALUE},{"REAL",REAL_PART},
        {"IMAG",IMAG_PART},{"DOMAIN",DOMAIN},{NULL,0}};
    V *terms=map(MAP);
    need(p,"(");
    do {
        int fn=match(p,functions_order);
        if (fn) need(p,"(");
        V *field=expression(p);
        uint64_t id=COUNT(field)==1 ? number(KEY(field,0)) : 0;
        if (field->domain!=REFERENCE || id<BOOK_KEY || id>BOOK_VALUE)
            error(p,"atteso un campo FOR in ORDER");
        if (fn) {
            need(p,")");
            V *params=map(MAP); append(params,field); field=op(fn,params);
        }
        int direction=match(p,directions);
        if (!direction) error(p,"atteso ASC, DESC o MIDDLE");
        V *term=map(MAP);
        append(term,field); append(term,index_key(direction));
        append(terms,term);
    } while (!p->u->error && take(p,","));
    need(p,")");
    append(args,terms);
}
static V *instruction(Parser *p) {
    static const Token ops[]={{"ADD",ADD},{"SUB",SUB},{"MUL",MUL},{"DIV",DIV},
        {"MOD",MOD},{"ROL",ROL},{"ROR",ROR},{"SHL",SHL},{"SHR",SHR},
        {"AND",BIT_AND},{"OR",BIT_OR},{"XOR",BIT_XOR},{"NOT",INVERT},{"NEG",NEG},
        {"ABS",ABS_VALUE},{"REAL",REAL_PART},{"IMAG",IMAG_PART},{"CONJ",CONJ},
        {"EQ",EQ},{"NE",NE},{"GT",GT},{"LT",LT},{"GE",GE},{"LE",LE},{NULL,0}};
    V *args=map(MAP);
    if (take(p,"SCRIVI")) {
        need(p,"DREAM");
        if (!is(p,";")) append(args,expression(p));
        need(p,";"); return op(WRITE_DREAM,args);
    }
    if (take(p,"CONCAT")) {
        append(args,expression(p)); need(p,","); append(args,expression(p));
        need(p,","); append(args,expression(p)); need(p,";");
        return op(CONCAT_TEXT,args);
    }
    if (is(p,"NEXT") || is(p,"=") || is(p,"*")) {
        int kind=take(p,"NEXT") ? NEXT_REG : take(p,"=") ? ASSIGN_REG : MULTIPLY_REG;
        if (kind==MULTIPLY_REG) need(p,"*");
        append(args,register_key(p));
        if (kind!=NEXT_REG) { need(p,","); append(args,kind==MULTIPLY_REG ? register_key(p) : register_operand(p)); }
        need(p,";"); return op(kind,args);
    }
    if (is(p,"NOT")) {
        Parser look=*p;
        next(&look);
        int state=take(&look,"CLONE") ? CLONING : match(&look,states);
        if (state && is(&look,";")) {
            *p=look; next(p);
            append(args,index_key(state));
            return op(VETO,args);
        }
    }
    if (is(p,"FITNESS") || is(p,"APOPTOSIS")) {
        append(args,index_key(match(p,states)));
        need(p,";");
        return op(REQUEST,args);
    }
    int id=match(p,ops);
    if (id) {
        if (id==ADD && take(p,"STREAM")) {
            append(args,register_key(p)); need(p,";"); return op(ADD_REGISTER,args);
        }
        if (id==ADD && is(p,"DREAM")) {
            Parser test=*p; next(&test);
            if (is(&test,";")) { *p=test; need(p,";"); return op(LEARN,args); }
        }
        append(args,expression(p));
        if (id>=NEG) {
            if (take(p,",")) append(args,expression(p));
        } else {
            need(p,","); append(args,expression(p));
            if (take(p,",")) append(args,expression(p));
            if ((id==ROL || id==ROR) && at(args,3) && at(args,2)->domain==NUMBER)
                error(p,"la rotazione richiede larghezza esplicita");
        }
    } else if (take(p,"FOR")) {
        if (take(p,"[")) {
            append(args,register_key(p)); need(p,"]"); need(p,",");
            append(args,register_operand(p));
            if (take(p,",")) append(args,register_operand(p));
            need(p,";"); return op(FOR_REG,args);
        }
        static const Token moves[]={{"FIRST",1},{"LAST",2},{"NEXT",3},{"PREVIOUS",4},{"DOWN",5},{"UP",6},{NULL,0}};
        int move=match(p,moves);
        if (move) { id=MOVE_KEY; append(args,index_key(move)); }
        else if (is(p,"VALUE")) {
            next(p);
            V *suffix=map(MAP);
            while (take(p,"[")) { ++p->depth; append(suffix,expression(p)); --p->depth; need(p,"]"); }
            append(args,op(BOOK_VALUE,suffix)); need(p,"="); append(args,expression(p)); id=SET;
        } else {
            id=OPEN_BOOK;
            if (is(p,"DREAM")) {
                next(p);
                V *path=map(MAP);
                while (take(p,"[")) { ++p->depth; append(path,subscript(p)); --p->depth; need(p,"]"); }
                append(args,op(MEM,path));
            } else if (is(p,"FOR")) {
                V *source=expression(p);
                if (!COUNT(source) || number(KEY(source,0))!=BOOK_VALUE) error(p,"atteso FOR VALUE");
                append(args,source);
            } else {
                bool input=take(p,"INPUT");
                if (!input) need(p,"OUTPUT");
                append(args,connector_ref(p,input ? INPUT : OUTPUT,true));
            }
            bool filter=take(p,"FILTER");
            if (filter && take(p,"KEY")) id=OPEN_KEYS;
            if (filter && take(p,"(")) { append(args,condition(p)); need(p,")"); }
            else {
                if (filter && id!=OPEN_KEYS) error(p,"predicato FILTER");
                append(args,null_value());
            }
            if (take(p,"ORDER")) book_order(p,args);
        }
    } else if (take(p,"IF") || take(p,"?")) {
        Parser look=*p;
        bool named=take(&look,"OUTPUT") && take(&look,"(") && !is(&look,"CELLID") &&
                   !is(&look,"PARENTID") && !is(&look,"DREAM") && !is(&look,"@") &&
                   strspn(look.word,"0123456789")!=strlen(look.word);
        Parser after=look;
        if (named) next(&after);
        if (named && take(&after,")") && is(&after,"==")) {
            *p=look;
            Symbol *source=intern(p,&p->u->tissues,p->word);
            source->used=true; source->observed=true;
            append(args,num(TISSUE_REF,source->id));
            next(p); need(p,")"); need(p,"==");
            append(args,expression(p)); need(p,":"); need(p,"OUTPUT"); need(p,"=");
            append(args,expression(p)); need(p,";");
            return op(OBSERVE,args);
        }
        append(args,condition(p)); need(p,":");
        if (++p->depth>16) error(p,"IF troppo profondo");
        append(args,instruction(p)); --p->depth;
        return op(IF,args);
    } else if (take(p,"WAIT")) { id=WAIT; append(args,condition(p)); }
    else if (is(p,"SLEEP") || is(p,"WAKE")) {
        id=is(p,"WAKE") ? WAKE : SLEEP;
        next(p);
        if (id==WAKE || !is(p,";")) append(args,kernel_target(p));
    }
    else if (take(p,"CLONE")) {
        id=CLONE;
        if (!is(p,";")) {
            V *name=expression(p);
            if (name->domain==STREAM_VALUE && !COUNT(name)) error(p,"destinazione CLONE vuota");
            append(args,name);
        }
    }
    else if (take(p,"DELAY")) { id=DELAY; append(args,expression(p)); }
    else if (is(p,"SWAP") || is(p,"MERGE")) {
        id=is(p,"SWAP") ? SWAP : MERGE; next(p);
        append(args,expression(p)); need(p,","); append(args,expression(p));
    }
    else if (take(p,"DELETE")) { id=DELETE_KEY; append(args,expression(p)); }
    else if (take(p,"CLEAR")) {
        if (take(p,"ANOMALY")) {
            id=CLEAR_ANOMALY; need(p,"("); append(args,expression(p)); need(p,")");
        } else { id=CLEAR_KEY; append(args,expression(p)); }
    } else if (take(p,"SOUND")) {
        id=SOUND; need(p,"INPUT"); need(p,"="); need(p,"OUTPUT");
    } else if (take(p,"ALLOC")) {
        id=PIXELS; need(p,"PIXELS");
        append(args,index_key(intern(p,&p->u->labels,p->word)->id)); next(p);
    } else if (take(p,"END")) { id=END_EACH; need(p,"EACH"); }
    else if (is(p,"EACH") || is(p,"LOOKUP") || is(p,"APPEND")) {
        id=is(p,"EACH") ? EACH : is(p,"LOOKUP") ? LOOKUP : APPEND;
        next(p);
        append(args,index_key(intern(p,&p->u->labels,p->word)->id)); next(p);
        if (id==EACH) need(p,"IN");
        if (id==LOOKUP) need(p,"BITMAP_FONT");
        append(args,index_key(intern(p,&p->u->labels,p->word)->id)); next(p);
    } else if (take(p,"READ")) {
        id=READ_REG;
        /* Bare READ INPUT binds the delivering inlet. Explicit indices
           and ordinary expressions continue to select their exact FIFO. */
        Parser look=*p;
        if (take(&look,"INPUT") && !is(&look,"[") && !is(&look,"(")) {
            *p=look;
            append(args,op(INPUT,map(MAP)));
        } else append(args,expression(p));
        append(args,index_key(intern(p,&p->u->labels,p->word)->id)); next(p);
    } else {
        V *dest=expression(p);
        append(args,dest);
        uint64_t target=COUNT(dest) ? number(KEY(dest,0)) : 0;
        V *inner=(target==PORT_OF || target==LOCAL_PORT) ? at(VAL(dest,0),2) : NULL;
        V *port=target==ADDRESS_OF ? at(VAL(dest,0),1) : NULL;
        if (COUNT(port) && number(KEY(port,0))==PORT_OF) port=at(VAL(port,0),2);
        bool address=COUNT(port) && (number(KEY(port,0))==INPUT || number(KEY(port,0))==OUTPUT)
                     && COUNT(VAL(port,0))==1;
        if ((target==INPUT || (COUNT(inner) && number(KEY(inner,0))==INPUT)) && is(p,";")) id=CONSUME;
        else {
            if (!address && target!=MEM && target!=OUTPUT && target!=KERNEL && target!=REG && target!=BOOK_VALUE &&
                !(target==LOCAL_PORT && COUNT(inner) && number(KEY(inner,0))==OUTPUT))
                error(p,"destinazione non scrivibile");
            id=SET; need(p,"="); append(args,expression(p));
        }
    }
    need(p,";");
    return op(id,args);
}
static V *ref(Parser *p, bool tissue) {
    Symbol *x=intern(p,tissue ? &p->u->tissues : &p->u->cells,p->word);
    x->used=true; next(p);
    need(p,tissue ? "]" : ")");
    return num(tissue ? TISSUE_REF : CELL_REF,x->id);
}
static V *member(Parser *p);
static void tissue_def(Parser *p, uint64_t id, V *members, int order);
static V *constant_cell(Parser *p,V *value) {
    char name[WORD];
    snprintf(name,sizeof name,"_#literal%llu_%llu",(unsigned long long)value->domain,(unsigned long long)number(value));
    Symbol *x=intern(p,&p->u->cells,name);
    if (!x->defined && !p->u->error) {
        V *g=map(GENOME), *ks=map(MAP), *code=map(CODE), *d=map(MAP);
        V *read=map(MAP), *args=map(MAP), *port=map(MAP), *path=map(MAP);
        append(port,index_key(1)); append(path,index_key(0));
        append(read,op(INPUT,map(MAP))); append(read,index_key(1));
        append(code,op(READ_REG,read));
        append(args,op(OUTPUT,port)); append(args,op(MEM,path));
        append(code,op(SET,args)); append(code,op(SLEEP,map(MAP)));
        append(ks,code); set(g,KERNELS,ks); set(d,0,copy(value)); set(g,DREAM,d);
        if (value->domain==CHAR_VALUE) set(g,SYMBOL,copy(value));
        set(at(p->u->program,CELLS),x->id,g);
        x->defined=true;
    }
    drop(value);
    return num(CELL_REF,x->id);
}
static bool quoted(Parser *p) {
    if (!is(p,"(")) return false;
    const char *q=p->p;
    while (*q==' ' || *q=='\t') ++q;
    return *q=='\'';
}
static V *symbols(Parser *p) {
    V *result=map(MAP);
    const unsigned char *q=(const unsigned char *)p->p;
    while (*q!='\'') ++q;
    ++q;
    while (*q && *q!='\'' && *q!='\n' && !p->u->error) {
        V *ch=cell_character(&q);
        if (!ch || result->n>=4096) { drop(ch); error(p,"simbolo UTF-8 o lunghezza"); break; }
        append(result,constant_cell(p,ch));
    }
    if (*q!='\'') error(p,"stringa non terminata");
    else { p->p=(const char *)q+1; next(p); need(p,")"); }
    return result;
}
static void symbol_tissue(Parser *p,uint64_t id,V *members) {
    tissue_def(p,id,members,1);
    if (!p->u->error) set(at(at(p->u->program,TISSUES),id),SYMBOL,index_key(1));
}
static V *member(Parser *p) {
    if (quoted(p)) {
        V *m=symbols(p);
        if (m->n==1) { V *ref=copy(VAL(m,0)); drop(m); return ref; }
        char name[WORD];
        snprintf(name,sizeof name,"_#text%zu",p->u->tissues.n+1);
        Symbol *t=intern(p,&p->u->tissues,name);
        symbol_tissue(p,t->id,m);
        return num(TISSUE_REF,t->id);
    }
    if (take(p,"[")) return ref(p,true);
    need(p,"(");
    if (isdigit((unsigned char)p->word[0]) && strspn(p->word,"0123456789")==strlen(p->word)) {
        V *v=index_key(literal(p)); need(p,")"); return constant_cell(p,v);
    }
    return ref(p,false);
}
static void tissue_def(Parser *p, uint64_t id, V *members, int order) {
    if (!id || id>p->u->tissues.n) { drop(members); error(p,"trama invalida"); return; }
    if (order && p->u->tissues.s[id-1].defined) {
        drop(members); error(p,"indice di trama già assegnato"); return;
    }
    V *t=map(OBJECT);
    set(t,MEMBERS,members); set(t,ORDER,index_key(order));
    set(at(p->u->program,TISSUES),id,t);
    p->u->tissues.s[id-1].defined=true;
}
static void link_to(Parser *p, V *a, V *b) {
    V *edge=map(OBJECT);
    set(edge,SOURCE,copy(a)); set(edge,TARGET,copy(b));
    append(at(p->u->program,LINKS),edge);
}
static bool initial_data(const V *v) {
    if (!v || v->domain==REFERENCE) return false;
    if (v->domain==CODE) return true;
    for (size_t i=0;i<COUNT(v);++i)
        if (!initial_data(KEY(v,i)) || !initial_data(VAL(v,i))) return false;
    return true;
}
static void define_cell(Parser *p, Symbol *s) {
    V *g=map(GENOME), *ks=map(MAP), *d=map(MAP);
    set(g,KERNELS,ks); set(g,DREAM,d);
    if (s->defined) error(p,"cellula duplicata");
    s->defined=true;
    if (!is(p,"{")) {
        V *args=map(MAP), *port=map(MAP), *code=map(CODE);
        append(port,index_key(1));
        append(args,op(OUTPUT,port)); append(args,expression(p));
        append(code,op(SET,args)); append(code,op(SLEEP,map(MAP))); append(ks,code);
    }
    while (take(p,"{")) {
        if (take(p,"Kernel")) {
            need(p,":");
            V *code=map(CODE);
            while (p->word[0] && !is(p,"}")) append(code,instruction(p));
            append(ks,code);
        } else if (take(p,"Dream")) {
            need(p,":");
            while (p->word[0] && !is(p,"}")) {
                if (take(p,"peso")) {
                    V *k=expression(p); need(p,"="); need(p,"opcode"); need(p,";");
                    if (!initial_data(k)) error(p,"chiave peso");
                    if (!at(g,WEIGHTS)) set(g,WEIGHTS,map(MAP));
                    put(at(g,WEIGHTS),k,index_key(1)); continue;
                }
                V *k=expression(p); need(p,"="); V *v=expression(p);
                if (!initial_data(k) || !initial_data(v)) error(p,"riferimento nel Dream iniziale");
                put(d,k,v); need(p,";");
            }
        } else if (take(p,"Fitness")) {
            need(p,":");
            V *rules=map(MAP), *phase=NULL;
            for (int i=0;i<3;i++) append(rules,map(MAP));
            set(g,FITNESS_DATA,rules);
            while (p->word[0] && !is(p,"}")) {
                if (take(p,"Clean")) phase=at(rules,1);
                else if (take(p,"Clone")) phase=at(rules,2);
                else if (take(p,"Mutation")) phase=at(rules,3);
                else if (!phase) error(p,"fase Fitness");
                else if (take(p,"stimoli")) {
                    int kind=take(p,"veloci") ? 120 : 121;
                    if (kind==121) { need(p,"in"); need(p,"diminuzione"); }
                    append(phase,op(kind,map(MAP)));
                } else if (take(p,"verifica")) { need(p,"tessuto"); append(phase,op(122,map(MAP))); }
                else if (take(p,"numeri")) {
                    need(p,"grandi"); V *args=map(MAP); append(args,expression(p)); append(phase,op(123,args));
                } else { append(phase,instruction(p)); continue; }
                need(p,";");
            }
        } else if (take(p,"Device")) {
            need(p,":");
            V *endpoint=device_endpoint(p->word);
            if (!endpoint || at(g,ENDPOINT)) {
                drop(endpoint); error(p,"nome Device non valido o duplicato");
            } else set(g,ENDPOINT,endpoint);
            next(p);
            need(p,";");
        } else error(p,"sezione non supportata");
        need(p,"}");
    }
    need(p,")");
    set(at(p->u->program,CELLS),s->id,g);
}
static unsigned action(Parser *p) {
    if (take(p,">")) {
        if (take(p,"+")) return PUSH_BACK;
        need(p,"-"); return POP_BACK;
    }
    if (take(p,"+")) { need(p,">"); return PUSH_FRONT; }
    if (take(p,"-")) { need(p,">"); return POP_FRONT; }
    return 0;
}
static uint64_t offset(Parser *p) {
    if (take(p,"-")) return literal(p);
    if (*p->word!='-') return 0;
    memmove(p->word,p->word+1,strlen(p->word));
    return literal(p);
}
typedef struct { V *orders; unsigned plus,minus; } Layout;
static V *sequence(Parser *p, Layout *layout, unsigned depth) {
    V *seq=map(OBJECT), *steps=map(MAP);
    set(seq,MEMBERS,steps);
    if (depth>20) { error(p,"ordinatore troppo profondo"); return seq; }
    bool independent=false;
    while (!p->u->error) {
        V *stage=map(OBJECT);
        append(steps,stage);
        if (independent) set(stage,PORT,index_key(1));
        if (take(p,"(")) {
            V *branches=map(MAP);
            set(stage,BRANCHES,branches);
            do { append(branches,sequence(p,layout,depth+1)); } while (take(p,","));
            need(p,")");
        } else if (is(p,"+") || is(p,"-")) {
            if (is(p,"+")) ++layout->plus; else ++layout->minus;
            next(p);
            Parser look=*p;
            if (take(&look,"..") && take(&look,"k")) {
                *p=look;
                uint64_t d=offset(p);
                if (d>9007199254740991ULL) error(p,"offset fuori intervallo");
                set(stage,SLOT,index_key(d));
                if (!at(layout->orders,d)) set(layout->orders,d,map(MAP));
            } else set(stage,SLOT,null_value());
        } else if (take(p,"n")) {
            set(stage,RELATIVE,index_key(1)); set(stage,ID,index_key(offset(p)));
        } else {
            Symbol *constant=find(&p->u->constants,p->word);
            if (constant) { set(stage,ID,index_key(constant->id)); next(p); }
            else if (isdigit((unsigned char)*p->word)) set(stage,ID,index_key(literal(p)));
            else error(p,"posto non valido");
        }
        if (take(p,".")) { set(seq,FEEDBACK,index_key(1)); break; }
        if (take(p,"..")) independent=false;
        else if (!depth && at(stage,BRANCHES) && take(p,",")) independent=true;
        else break;
    }
    return seq;
}
static V *destination(Parser *p, uint64_t id) {
    V *ts=at(p->u->program,TISSUES);
    if (!at(ts,id)) tissue_def(p,id,map(MAP),1);
    return at(ts,id);
}
static bool simple(V *schema) {
    V *s=at(schema,MEMBERS);
    return COUNT(s)==2 && number(at(VAL(s,0),ID))==1 && !at(VAL(s,0),RELATIVE) &&
        at(VAL(s,1),RELATIVE) && !number(at(VAL(s,1),ID)) && !at(schema,FEEDBACK);
}
/* An edit of a fixed path uses a local gap. A shared suffix on parallel
   branches is a single convergence, unlike repeated dynamic visits. */
static void anchor(V *schema, Layout *layout) {
    V *steps=at(schema,MEMBERS);
    for (size_t i=0; i<steps->n; ++i) {
        V *stage=VAL(steps,i), *branches=at(stage,BRANCHES);
        if (at(stage,SLOT) && at(stage,SLOT)->domain==NIL && steps->n>1) {
            set(stage,SLOT,index_key(0));
            set(layout->orders,0,map(MAP));
        }
        if (!branches) continue;
        size_t shared=0;
        for (size_t j=0; j<branches->n; ++j) {
            V *b=at(VAL(branches,j),MEMBERS);
            if (b->n>=2 && at(VAL(b,b->n-1),SLOT)) ++shared;
        }
        if (shared<2) {
            for (size_t j=0; j<branches->n; ++j) anchor(VAL(branches,j),layout);
            continue;
        }
        V *picked=map(MAP), *rest=map(MAP), *path=map(MAP);
        V *group=map(OBJECT), *slot=map(OBJECT), *sub=map(OBJECT);
        set(group,BRANCHES,picked);
        set(slot,SLOT,index_key(0)); set(layout->orders,0,map(MAP));
        append(path,group); append(path,slot); set(sub,MEMBERS,path);
        for (size_t j=0; j<branches->n; ++j) {
            V *b=at(VAL(branches,j),MEMBERS);
            if (b->n>=2 && at(VAL(b,b->n-1),SLOT)) {
                if (!picked->n) append(rest,sub);
                erase(b,KEY(b,b->n-1));
                append(picked,copy(VAL(branches,j)));
            } else append(rest,copy(VAL(branches,j)));
        }
        set(stage,BRANCHES,rest);
    }
}
static V *selection(Parser *p, unsigned mode) {
    if (take(p,"[")) return ref(p,true);
    need(p,"(");
    if (take(p,")")) return NULL;
    if (mode>=POP_BACK && !find(&p->u->cells,p->word)) {
        next(p); need(p,")"); return num(CELL_REF,0);
    }
    return ref(p,false);
}
/* For explicit edits inside a linear order, positions refer to the original
   neighbours. Track each gap separately even after other insertions. */
static size_t index_of(V *stage, size_t n) {
    size_t i=(size_t)number(at(stage,ID));
    if (at(stage,RELATIVE)) return i<n ? n-i : 0;
    return i;
}
static bool linear_edit(Parser *p, V *t, V *schema, unsigned mode) {
    V *steps=at(schema,MEMBERS), *m=at(t,MEMBERS);
    if (at(t,PERMUTATIONS) || at(schema,FEEDBACK)) return false;
    size_t slot=0;
    for (size_t j=0; j<steps->n; ++j) {
        V *stage=VAL(steps,j);
        if (at(stage,BRANCHES)) return false;
        if (at(stage,SLOT)) {
            if (slot || !j || j+1==steps->n || at(stage,SLOT)->domain!=NIL) return false;
            slot=j;
        }
    }
    if (!slot) return false;
    size_t n=at(t,FIXED) ? (size_t)number(at(t,FIXED)) : m->n;
    bool reverse=index_of(VAL(steps,0),n)==n;
    V *plan=at(t,ORDER);
    size_t before=index_of(VAL(steps,slot-1),n), after=index_of(VAL(steps,slot+1),n);
    bool valid=n>=2 && (reverse ? before==after+1 : after==before+1);
    if (plan->dict) {
        valid=valid && plan->n==m->n-1 && !at(at(t,SCHEMA),FEEDBACK);
        for (size_t j=0; valid && j<plan->n; ++j)
            valid=number(at(VAL(plan,j),SOURCE))==(reverse ? m->n-j : j+1) &&
                  number(at(VAL(plan,j),TARGET))==(reverse ? m->n-j-1 : j+2);
    } else valid=valid && !reverse && number(plan)==1;
    size_t prior=0;
    for (size_t j=0; valid && j<steps->n; ++j) {
        if (j==slot) continue;
        size_t k=index_of(VAL(steps,j),n);
        valid=k && k<=n && (prior ? (reverse ? k<prior : k>prior) : k==(reverse ? n : 1));
        prior=k;
    }
    if (!valid || prior!=(reverse ? 1 : n)) { error(p,"innesto incompatibile"); return true; }
    V *ref=selection(p,mode);
    if (!ref) { error(p,"membro mancante"); return true; }
    if (!at(t,GAPS)) { set(t,GAPS,map(MAP)); set(t,FIXED,index_key(n)); }
    V *gaps=at(t,GAPS);
    size_t gap=reverse ? after : before, start=gap, count=(size_t)number(at(gaps,gap));
    for (size_t i=0; i<gaps->n; ++i)
        if (number(KEY(gaps,i))<gap) start+=(size_t)number(VAL(gaps,i));
    size_t pos=0;
    while (pos<m->n && !equal(VAL(m,pos),ref,false)) ++pos;
    bool add=mode<=PUSH_FRONT;
    if ((add && pos==m->n) || (!add && pos>=start && pos<start+count)) {
        if (add) pos=start+(((mode==PUSH_FRONT)!=reverse) ? 0 : count);
        V *out=map(MAP);
        for (size_t j=0; j<=m->n; ++j) {
            if (j==pos && add) append(out,copy(ref));
            if (j<m->n && (add || j!=pos)) append(out,copy(VAL(m,j)));
        }
        set(t,MEMBERS,out);
        set(gaps,gap,index_key(add ? count+1 : count-1));
        if (reverse) {
            V *seq=map(OBJECT), *path=map(MAP), *first=map(OBJECT), *last=map(OBJECT);
            set(first,RELATIVE,index_key(1)); set(first,ID,index_key(0)); set(last,ID,index_key(1));
            append(path,first); append(path,last); set(seq,MEMBERS,path); set(t,SCHEMA,seq);
            if (!plan_order(t)) error(p,"intervallo non valido");
        } else {
            set(t,ORDER,index_key(1));
            V *key=index_key(SCHEMA); erase(t,key); drop(key);
            key=index_key(SOURCE); erase(t,key); drop(key);
            key=index_key(TARGET); erase(t,key); drop(key);
        }
    }
    drop(ref);
    return true;
}

static bool same_paths(V *a, V *b) {
    if (!a || !b || !a->dict || !b->dict || a->n!=b->n) return false;
    for (size_t i=0; i<a->n; ++i) {
        size_t j=0;
        while (j<b->n && !(equal(at(VAL(a,i),SOURCE),at(VAL(b,j),SOURCE),false) &&
                            equal(at(VAL(a,i),TARGET),at(VAL(b,j),TARGET),false))) ++j;
        if (j==b->n) return false;
    }
    return true;
}
/* Lower a parallel prefix and its collector into ordinary ordinal edges.
   Each predecessor owns an independent input at the collector. */
static void collect_prefix(Parser *p,uint64_t id) {
    need(p,"n");
    if (offset(p)!=1) error(p,"atteso n-1");
    need(p,"="); need(p,"n"); need(p,")"); need(p,"=");
    V *m=map(MAP);
    do { append(m,member(p)); }
    while (!p->u->error && (take(p,",") || (p->line==p->previous && (is(p,"[") || is(p,"(")))));
    if (p->line==p->previous) take(p,"=");
    if (p->u->error || m->n<2 || m->n>4096) { drop(m); error(p,"sorgenti della raccolta"); return; }
    tissue_def(p,id,m,1);
    if (p->u->error) return;
    V *t=at(at(p->u->program,TISSUES),id), *schema=map(OBJECT), *steps=map(MAP);
    V *group=map(OBJECT), *branches=map(MAP), *last=map(OBJECT);
    for (size_t i=1;i<m->n;++i) {
        V *path=map(OBJECT), *stages=map(MAP), *stage=map(OBJECT);
        set(stage,ID,index_key(i)); append(stages,stage); set(path,MEMBERS,stages);
        append(branches,path);
    }
    set(group,BRANCHES,branches); append(steps,group);
    set(last,ID,index_key(0)); set(last,RELATIVE,index_key(1)); set(last,PORT,index_key(1));
    append(steps,last); set(schema,MEMBERS,steps); set(t,SCHEMA,schema);
    if (!plan_order(t)) error(p,"raccolta non valida");
}
static void ordered_tissue(Parser *p, uint64_t id) {
    Parser look=*p;
    if (take(&look,"n") && (is(&look,"-1") || (take(&look,"-") && is(&look,"1")))) {
        next(&look);
        if (is(&look,"=")) { collect_prefix(p,id); return; }
    }
    Layout layout={map(MAP),0,0};
    V *schema=sequence(p,&layout,0);
    need(p,")"); need(p,"=");
    unsigned mode=action(p);
    if ((layout.minus && mode<POP_BACK) || (layout.plus && mode>=POP_BACK && !layout.orders->n))
        error(p,"segno di innesto");
    V *steps=at(schema,MEMBERS);
    bool parallel=steps->n==1 && at(VAL(steps,0),RELATIVE) &&
                  !number(at(VAL(steps,0),ID)) && !at(schema,FEEDBACK);
    if (parallel) set(VAL(steps,0),SLOT,null_value());
    if (!mode && !p->u->error) {
        V *members=map(MAP);
        do { append(members,member(p)); }
        while (take(p,",") || (p->line==p->previous && (is(p,"[") || is(p,"("))));
        if (p->line==p->previous) take(p,"=");
        bool text=simple(schema) && COUNT(members);
        for (size_t j=0; text && j<members->n; ++j) {
            V *part=VAL(members,j);
            text=part->domain==CELL_REF && at(at(at(p->u->program,CELLS),number(part)),SYMBOL);
        }
        if (text) symbol_tissue(p,id,members); else tissue_def(p,id,members,1);
    }
    if (!p->u->error) {
        V *t=destination(p,id);
        if (mode && linear_edit(p,t,schema,mode)) {
            drop(schema); drop(layout.orders); return;
        }
        if (mode && !at(t,PERMUTATIONS)) anchor(schema,&layout);
        if (at(t,PERMUTATIONS)) {
            if (!at(t,ANCHOR) && !equal(schema,at(t,SCHEMA),false))
                error(p,"ordinatore incompatibile");
        } else if (!simple(schema)) {
            V *old=mode ? copy(at(t,ORDER)) : NULL;
            if (parallel || layout.plus || layout.minus) {
                set(t,FIXED,index_key(parallel ? 0 : at(t,MEMBERS)->n));
                set(t,PERMUTATIONS,copy(layout.orders));
                if (mode) set(t,ANCHOR,index_key(1));
            }
            set(t,SCHEMA,copy(schema));
            if (!plan_order(t)) error(p,"ordinatore fuori trama");
            if (old && old->dict && !same_paths(old,at(t,ORDER))) error(p,"innesto incompatibile");
            drop(old);
        }
        if (mode && !p->u->error) {
            V *ref=selection(p,mode);
            if (!edit_order(t,ref,mode)) error(p,"innesto incompatibile");
            drop(ref);
        }
    }
    drop(schema); drop(layout.orders);
}
static void change(Parser *p, V *a, unsigned mode) {
    unsigned wrap=0;
    V *selected=NULL;
    Parser look=*p;
    if (take(&look,"[") && take(&look,"]")) {
        *p=look; wrap=1;
    } else {
        selected=selection(p,mode);
        if (!selected && p->line==p->previous && take(p,"=")) {
            need(p,">"); need(p,"+"); need(p,"["); need(p,"]");
            wrap=2;
        }
    }
    if (wrap && (p->line!=p->previous || !is(p,"["))) error(p,"destinazione della conversione");
    if (p->line!=p->previous || !is(p,"[")) {
        if (a->domain!=TISSUE_REF) { error(p,"destinazione della conversione"); drop(selected); return; }
        V *t=destination(p,number(a));
        if (mode==PUSH_FRONT && !at(t,PERMUTATIONS)) mode=PUSH_BACK;
        if (!edit_order(t,selected,mode)) error(p,"innesto incompatibile");
    } else {
        V *target=member(p), *edge=map(OBJECT);
        destination(p,number(target));
        set(edge,SOURCE,copy(a)); set(edge,TARGET,copy(target)); set(edge,ACTION,index_key(mode));
        if (selected) set(edge,SELECTED,copy(selected));
        if (wrap) set(edge,WRAP,index_key(wrap));
        append(at(p->u->program,LINKS),edge);
        while (p->line==p->previous && take(p,"=")) {
            V *next=member(p), *links=at(p->u->program,LINKS);
            bool exists=false;
            for (size_t j=0; j<links->n; ++j)
                if (equal(at(VAL(links,j),SOURCE),target,false) &&
                    equal(at(VAL(links,j),TARGET),next,false)) exists=true;
            if (!exists) link_to(p,target,next);
            drop(target); target=next;
        }
        drop(target);
    }
    drop(selected);
}
static void declaration(Parser *p) {
    bool start=take(p,"=");
    if (!is(p,"[") && !is(p,"(")) {
        if (strlen(p->word)>=WORD) { error(p,"etichetta troppo lunga"); return; }
        char name[WORD]; strcpy(name,p->word); next(p); need(p,"=");
        if (take(p,"(")) define_cell(p,intern(p,&p->u->cells,name));
        else {
            if (find(&p->u->constants,name)) { error(p,"costante duplicata"); return; }
            Symbol *s=intern(p,&p->u->constants,name);
            s->id=literal(p);
        }
        return;
    }
    V *a=member(p);
    if (p->u->error) { drop(a); return; }
    if (p->line==p->previous && (is(p,"(") || is(p,"["))) {
        Parser look=*p;
        bool collective=is(p,"[");
        next(&look);
        if (take(&look,collective ? "]" : ")")) {
            *p=look;
            need(p,"="); need(p,">"); need(p,"[");
            V *target=ref(p,true), *edge=map(OBJECT);
            if (equal(a,target,false)) error(p,"trasporto circolare");
            set(edge,SOURCE,a); set(edge,TARGET,target);
            set(edge,EXPORT_GRAPH,index_key(collective));
            append(at(p->u->program,LINKS),edge);
            return;
        }
    }
    if (a->domain==CELL_REF) {
        if (p->line==p->previous && take(p,"=")) {
            Parser look=*p;
            unsigned mode=action(&look);
            if (mode && (is(&look,"(") || (is(&look,"[") && *look.p==']'))) {
                *p=look; change(p,a,mode); drop(a); return;
            }
            need(p,">"); need(p,"+"); need(p,"[");
            V *b=ref(p,true), *members=map(MAP);
            /* Resolve templates only after library loading. Each named
               destination is a separate instance, even with identical code. */
            append(members,a); tissue_def(p,number(b),members,0);
            if (!p->u->error && strcmp(p->u->cells.s[number(a)-1].name,p->u->tissues.s[number(b)-1].name))
                set(at(at(p->u->program,TISSUES),number(b)),TEMPLATE_ID,copy(a));
            drop(b);
        } else {
            p->u->cells.s[number(a)-1].standalone=true;
            drop(a);
        }
        return;
    }
    uint64_t id=number(a);
    if (is(p,"=") && !start && p->line==p->previous) {
        Parser look=*p;
        next(&look);
        unsigned mode=action(&look);
        if (mode) {
            *p=look; change(p,a,mode); drop(a); return;
        }
        if (quoted(&look)) {
            *p=look;
            V *items=symbols(p);
            while (!p->u->error && take(p,",")) {
                if (!quoted(p)) { error(p,"atteso un simbolo"); break; }
                V *more=symbols(p);
                for (size_t i=0;i<more->n;++i) append(items,copy(VAL(more,i)));
                drop(more);
            }
            symbol_tissue(p,id,items); drop(a); return;
        }
        if (is(&look,"(")) {
            Parser test=look;
            next(&test);
            if (!is(&test,"{")) {
                *p=look;
                V *members=map(MAP);
                do { append(members,member(p)); } while (take(p,","));
                tissue_def(p,id,members,1);
                drop(a); return;
            }
        }
        if (take(&look,"(") && is(&look,"{")) {
            *p=look;
            char name[WORD];
            snprintf(name,sizeof name,"_#%zu",p->u->cells.n+1);
            Symbol *s=intern(p,&p->u->cells,name);
            define_cell(p,s);
            V *members=map(MAP);
            append(members,num(CELL_REF,s->id));
            tissue_def(p,id,members,0);
            drop(a); return;
        }
    }
    if (p->line==p->previous) take(p,"\\");
    if (p->line==p->previous && take(p,"(")) {
        if (is(p,"{")) {
            const char *name=p->u->tissues.s[id-1].name;
            Symbol *s=intern(p,&p->u->cells,name);
            define_cell(p,s);
            V *members=map(MAP);
            append(members,num(CELL_REF,s->id));
            tissue_def(p,id,members,0);
        } else {
            ordered_tissue(p,id);
        }
    } else {
        if (start) {
            V *initial=null_value();
            link_to(p,initial,a);
            while (p->line==p->previous && take(p,",")) {
                V *target=member(p);
                link_to(p,initial,target);
                drop(target);
            }
            drop(initial);
        }
        V *first=copy(a);
        while (p->line==p->previous && take(p,"=")) {
            if (take(p,".")) {
                link_to(p,a,first);
                V *links=at(p->u->program,LINKS);
                set(VAL(links,links->n-1),FEEDBACK,index_key(1));
                break;
            }
            unsigned mode=action(p);
            if (mode) { change(p,a,mode); break; }
            V *b=member(p);
            link_to(p,a,b);
            /* A direct line is distinct from an explicit entry chain. */
            if (!start && equal(first,a,false)) {
                V *links=at(p->u->program,LINKS);
                Parser after=*p;
                if (p->line!=p->previous || !take(&after,"=") || is(&after,".") || is(&after,">"))
                    set(VAL(links,links->n-1),DIRECT,index_key(1));
            }
            drop(a); a=b;
        }
        drop(first);
    }
    drop(a);
}
static bool parse(Unit *u, const char *path) {
    FILE *f=fopen(path,"rb");
    if (!f) { if (errno!=ENOENT) u->error=true; return false; }
    if (fseek(f,0,SEEK_END)) { u->error=true; fclose(f); return false; }
    long n=ftell(f);
    if (n<0 || n>(long)CELL_LIMIT) { u->error=true; fclose(f); return false; }
    rewind(f);
    char *text=allocate((size_t)n+1);
    bool ok=fread(text,1,(size_t)n,f)==(size_t)n && !memchr(text,0,(size_t)n);
    fclose(f);
    Parser p={.u=u,.path=path,.p=text,.line=1};
    if (!ok) error(&p,"lettura sorgente");
    if (n>=3 && !memcmp(text,"\xEF\xBB\xBF",3)) p.p+=3;
    next(&p);
    while (p.word[0]) declaration(&p);
    free(text);
    return true;
}
static bool module_in(Unit *u,const char *directory,const char *name) {
    char path[1400];
    if (snprintf(path,sizeof path,"%s%s.cell",directory,name)>=(int)sizeof path) {
        u->error=true; return false;
    }
    if (parse(u,path) || u->error) return true;
    char *stem=path+strlen(directory);
    bool changed=false;
    for (size_t i=0;name[i];++i) {
        stem[i]=(char)tolower((unsigned char)name[i]);
        if (stem[i]!=name[i]) changed=true;
    }
    return changed && parse(u,path);
}
static bool library(Unit *u, const char *name, bool *system) {
    char path[1400];
    if (strspn(name,"0123456789")==strlen(name)) return false;
    if (module_in(u,u->directory,name)) return true;
    if (!*system) {
        *system=true;
        snprintf(path,sizeof path,"%s/library/system.cell",u->root);
        FILE *lib=fopen(path,"rb");
        if (lib) {
            char line[1024], prefix[WORD+3];
            snprintf(prefix,sizeof prefix,"[%s]",name);
            bool known=false;
            while (fgets(line,sizeof line,lib)) if (!strncmp(line,prefix,strlen(prefix))) known=true;
            fclose(lib);
            if (known && parse(u,path)) return true;
            *system=false;
        }
    }
    snprintf(path,sizeof path,"%s/devices/",u->root);
    if (module_in(u,path,!strcmp(name,"KEYBOARD") ? "Keyboard" : name)) return true;
    snprintf(path,sizeof path,"%s/library/",u->root);
    return module_in(u,path,name);
}
/* Logical indices start at zero. Physical IDs also include the wrappers
   of direct cells, so they cannot be used to resolve numeric references. */
static Symbol *automatic_alias(Unit *u,Symbol *missing) {
    uint64_t wanted,index,next=0;
    if (!tissue_index(u,missing->name,&wanted) || wanted>=MAX_NAMES) return NULL;
    bool reserved[MAX_NAMES]={0};
    V *groups=at(u->program,TISSUES);
    for (size_t i=0;i<u->tissues.n;++i) {
        Symbol *s=&u->tissues.s[i];
        V *t=at(groups,s->id);
        if (t && number(at(t,ORDER)) && tissue_index(u,s->name,&index) && index<MAX_NAMES)
            reserved[index]=true;
    }
    for (Symbol *s=u->tissues.s;s<missing;++s) {
        V *t=at(groups,s->id);
        if (!t || !number(at(t,ORDER)) || tissue_index(u,s->name,&index)) continue;
        while (next<MAX_NAMES && reserved[next]) ++next;
        if (next>wanted) break;
        if (next++==wanted) return s;
    }
    return NULL;
}
static void resolve_refs(V *v,uint64_t old_id,uint64_t id) {
    for (size_t i=0;i<COUNT(v);++i) {
        V *child=VAL(v,i);
        if (child->domain==TISSUE_REF && number(child)==old_id) {
            VAL(v,i)=num(TISSUE_REF,id);
            drop(child);
        } else resolve_refs(child,old_id,id);
    }
}
static void implicit_label(Unit *u,Symbol *missing,bool tissue) {
    Parser p={.u=u,.path="implicit label",.line=1};
    Symbol *cell=missing;
    if (tissue) {
        cell=find(&u->cells,missing->name);
        if (!cell || !cell->standalone) {
            char key[WORD];
            snprintf(key,sizeof key,"_#implicit%llu",(unsigned long long)missing->id);
            cell=intern(&p,&u->cells,key);
        }
    }
    if (u->error) return;
    if (!cell->defined) {
        V *g=map(GENOME);
        set(g,KERNELS,map(MAP)); set(g,DREAM,map(MAP));
        set(at(u->program,CELLS),cell->id,g);
        cell->defined=true;
    }
    if (tissue || cell->standalone) {
        Symbol *t=tissue ? missing : intern(&p,&u->tissues,cell->name);
        if (u->error || t->defined) return;
        V *members=map(MAP);
        append(members,num(CELL_REF,cell->id));
        tissue_def(&p,t->id,members,1);
    }
}
V *compile_file(const char *path, const char *root) {
    Unit *u=allocate(sizeof *u);
    u->root=root;
    Parser labels={.u=u};
    intern(&labels,&u->labels,"left");
    intern(&labels,&u->labels,"right");
    intern(&labels,&u->labels,"previous");
    intern(&labels,&u->labels,"code");
    intern(&labels,&u->labels,"operation");
    intern(&labels,&u->labels,"cell");
    intern(&labels,&u->labels,"kernel");
    intern(&labels,&u->labels,"event");
    V *program=u->program=map(PROGRAM);
    set(program,DOMAINS,map(MAP)); set(program,CELLS,map(MAP));
    set(program,TISSUES,map(MAP)); set(program,LINKS,map(MAP));
    size_t dir=0;
    for (size_t i=0; path[i]; ++i) if (path[i]=='/' || path[i]=='\\') dir=i+1;
    if (dir>=sizeof u->directory) u->error=true;
    else memcpy(u->directory,path,dir);
    if (!parse(u,path)) { fprintf(stderr,"File non leggibile: %s\n",path); u->error=true; }
    bool system=false;
    for (size_t step=0; step<=MAX_NAMES*2 && !u->error; ++step) {
        Symbol *missing=NULL;
        Table *tables[]={&u->cells,&u->tissues};
        for (size_t j=0; j<2 && !missing; ++j)
            for (size_t i=0; i<tables[j]->n; ++i) {
                Symbol *s=&tables[j]->s[i];
                if (s->used && !s->defined) { missing=s; break; }
            }
        if (!missing) break;
        if (find(&u->tissues,missing->name)==missing) {
            Symbol *alias=automatic_alias(u,missing);
            if (alias) {
                resolve_refs(program,missing->id,alias->id);
                missing->defined=true;
                continue;
            }
        }
        if (missing->observed) {
            Symbol *cell=find(&u->cells,missing->name);
            if (cell && cell->defined) {
                V *members=map(MAP), *t=map(OBJECT);
                append(members,num(CELL_REF,cell->id));
                set(t,MEMBERS,members); set(t,ORDER,index_key(0));
                set(at(program,TISSUES),missing->id,t);
                missing->defined=true;
                continue;
            }
        }
        bool found=library(u,missing->name,&system);
        if (u->error) break;
        if (!found) {
            implicit_label(u,missing,find(&u->tissues,missing->name)==missing);
        } else if (!missing->defined) {
            fprintf(stderr,"Riferimento non risolto: %s\n",missing->name); u->error=true;
        }
    }
    V *ts=at(program,TISSUES), *gs=at(program,CELLS);
    for (size_t j=0; !u->error && j<ts->n; ++j) {
        V *t=VAL(ts,j), *base=at(t,TEMPLATE_ID);
        if (!base) continue;
        V *definition=at(gs,number(base));
        if (!definition || gs->n>=MAX_NAMES) { u->error=true; break; }
        uint64_t id=++u->cells.n;
        V *clone=copy(definition);
        set(clone,TEMPLATE_ID,copy(base));
        set(gs,id,clone);
        set(at(t,MEMBERS),1,num(CELL_REF,id));
    }
    V *links=at(program,LINKS);
    for (size_t j=0; !u->error && j<links->n; ++j) {
        V *e=VAL(links,j);
        if (!at(e,ACTION) || at(e,SELECTED) || number(at(e,ACTION))>PUSH_FRONT) continue;
        Parser p={.u=u,.path=path,.line=1,.p="{Kernel: INPUT; OUTPUT = DREAM[0]; SLEEP;})"};
        Symbol template={.id=u->cells.n+1};
        next(&p);
        define_cell(&p,&template);
        V *gs=at(program,CELLS), *id=index_key(template.id);
        set(program,MATERIAL,copy(get(gs,id)));
        erase(gs,id); drop(id);
        break;
    }
    if (u->error || !validate(program)) { drop(program); program=NULL; }
    free(u);
    return program;
}
