#include "cell.h"
#include "imath/imrat.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>

#define N mp_rat_numer_ref
#define D mp_rat_denom_ref
#define LIMIT 10000
static const char *names[]={
    [NUMBER]="", [BYTE]="BYTE", [INTEGER]="INT", [BOOL_VALUE]="BOOL",
    [DURATION]="DURATION", [BIT]="BIT", [UINT_VALUE]="UINT",
    "INT8","INT16","INT32","INT64","UINT8","UINT16","UINT32","UINT64",
    "DECIMAL","FLOAT","DOUBLE","RATIONAL","CHAR","IMAGINARY","COMPLEX"
};
int numeric_domain(const char *s) {
    for (int i=2;i<=COMPLEX_VALUE;++i) if (names[i] && !strcmp(names[i],s)) return i;
    return 0;
}
static int width(int t) {
    if (t==BIT) return 1;
    if (t==BYTE) return 8;
    if (t==INTEGER || t==UINT_VALUE) return 32;
    return t>=I8 && t<=U64 ? 8<<((t-I8)%4) : 0;
}
static bool signed_type(int t) { return t==INTEGER || (t>=I8 && t<=I64); }
static bool scalar(const V *v) {
    return v && !v->dict && v->domain<=COMPLEX_VALUE && names[v->domain];
}
static char *dupstr(const char *s) {
    char *r=allocate(strlen(s)+1); strcpy(r,s); return r;
}
static bool parse(mp_rat q, const char *s) {
    if (!s || !*s || strlen(s)>LIMIT) return false;
    if (s[0]=='0' && s[1] && strchr("xXbB",s[1]))
        return s[2] && mp_int_read_string(N(q),s[1]=='x'||s[1]=='X'?16:2,s+2)==MP_OK;
    if (strchr(s,'/')) return mp_rat_read_string(q,10,s)==MP_OK;
    char *digits=dupstr(s), *p=digits;
    if (*s=='-') *p++=*s++;
    if (*s<'0' || *s>'9') { free(digits); return false; }
    while (*s>='0' && *s<='9') *p++=*s++;
    long places=0;
    if (*s=='.') {
        ++s;
        while (*s>='0' && *s<='9') { *p++=*s++; ++places; }
    }
    *p=0;
    if (*s=='e' || *s=='E') {
        char *end;
        long e=strtol(++s,&end,10);
        if (end==s || e>LIMIT || e< -LIMIT) { free(digits); return false; }
        places-=e; s=end;
    }
    bool ok=!*s && places<=LIMIT && mp_int_read_string(N(q),10,digits)==MP_OK;
    free(digits);
    if (!ok) return false;
    mp_int_expt_value(10,labs(places),D(q));
    if (places<0) {
        mp_int_mul(N(q),D(q),N(q)); mp_int_set_value(D(q),1);
    }
    return mp_rat_reduce(q)==MP_OK;
}
static char *exact(mp_rat q) {
    mpz_t den; mp_int_init_copy(&den,D(q));
    int places=0;
    for (int prime=2;prime<=5;prime+=3) {
        int count=0; mp_small rem;
        while (mp_int_mod_value(&den,prime,&rem)==MP_OK && !rem) {
            mp_int_div_value(&den,prime,&den,NULL);
            if (++count>LIMIT) { mp_int_clear(&den); return NULL; }
        }
        if (count>places) places=count;
    }
    bool finite=mp_int_compare_value(&den,1)==0;
    mp_int_clear(&den);
    char *out=allocate(LIMIT+2);
    mp_result rc=!places && mp_rat_is_integer(q) ? mp_int_to_string(N(q),10,out,LIMIT+2) :
        finite ? mp_rat_to_decimal(q,10,places,MP_ROUND_DOWN,out,LIMIT+2) :
                 mp_rat_to_string(q,10,out,LIMIT+2);
    if (rc!=MP_OK || strlen(out)>LIMIT) { free(out); return NULL; }
    return out;
}
/* Canonical nonnegative integers retain the original CELL/1 bytes.
   Other values use an ASCII scalar or component pair with a terminal zero. */
static bool extended(const V *v) { return v->n>1 && !v->data[v->n-1]; }
bool numeric_valid(const V *v) {
    if (v->domain>COMPLEX_VALUE || !names[v->domain]) return true;
    if (v->dict || !v->n) return false;
    if (!extended(v)) return v->n<=8;
    if (v->n>LIMIT*2+2) return false;
    for (size_t i=0;i+1<v->n;++i)
        if (!v->data[i] || !strchr("0123456789-+e.,/",v->data[i])) return false;
    return true;
}
static bool unpack(const V *v,mp_rat re,mp_rat im) {
    if (!v || !v->domain) return true;
    if (!scalar(v) || !numeric_valid(v)) return false;
    if (!extended(v)) {
        char s[32]; snprintf(s,sizeof s,"%llu",(unsigned long long)number(v));
        return parse(re,s);
    }
    const char *s=(const char *)v->data, *comma=strchr(s,',');
    if (!comma) return parse(re,s);
    char *part=dupstr(s); part[comma-s]=0;
    bool ok=parse(re,part) && parse(im,comma+1); free(part); return ok;
}
static char *floating(double x) {
    if (!isfinite(x)) return NULL;
    if (x==0) return dupstr("0");
    char s[64];
    for (int i=1;i<=17;++i) {
        snprintf(s,sizeof s,"%.*g",i,x);
        if (strtod(s,NULL)==x) break;
    }
    char *e=strchr(s,'e');
    if (e && fabs(x)>=1e-6 && fabs(x)<1e21) {
        mpq_t q; mp_rat_init(&q); parse(&q,s);
        char *out=exact(&q); mp_rat_clear(&q); return out;
    }
    if (e && e[2]=='0') memmove(e+2,e+3,strlen(e+3)+1);
    return dupstr(s);
}
static double decimal(mp_rat q) {
    char *s=exact(q);
    if (!s) return NAN;
    char *end; double x=strtod(s,&end);
    if (*end=='/') x/=strtod(end+1,NULL);
    free(s); return x;
}
static V *pack(int type,const char *s) {
    if (!s) return NULL;
    if (*s!='-') {
        char *end; errno=0;
        unsigned long long n=strtoull(s,&end,10);
        if (!errno && !*end) return num(type,n);
    }
    return blob(type,s,strlen(s)+1);
}
static V *result(int type,mp_rat q,mp_rat im) {
    bool imag=mp_rat_compare_zero(im)!=0;
    if (type==IMAGINARY_VALUE && mp_rat_compare_zero(q)) type=NUMBER;
    if (imag || type==COMPLEX_VALUE || type==IMAGINARY_VALUE) {
        if (type!=COMPLEX_VALUE && type!=IMAGINARY_VALUE) type=NUMBER;
        char *r=exact(q), *i=exact(im);
        V *out=NULL;
        if (r && i) {
            size_t len=strlen(r)+strlen(i)+2;
            char *s=allocate(len); snprintf(s,len,"%s,%s",r,i);
            out=blob(type,s,len); free(s);
        }
        free(r); free(i); return out;
    }
    if (type==BOOL_VALUE) return num(type,mp_rat_compare_zero(q)!=0);
    int w=width(type);
    if (w || type==DURATION || type==CHAR_VALUE) {
        mp_int_div(N(q),D(q),N(q),NULL); mp_int_set_value(D(q),1);
        if (w) {
            mpz_t base; mp_int_init(&base);
            mp_int_expt_value(2,w,&base); mp_int_mod(N(q),&base,N(q));
            if (signed_type(type) && mp_int_count_bits(N(q))==(mp_size)w)
                mp_int_sub(N(q),&base,N(q));
            mp_int_clear(&base);
        }
        if (type==CHAR_VALUE) {
            mp_small n;
            if (mp_int_to_int(N(q),&n)!=MP_OK || n<0 || n>0x10ffff ||
                (n>=0xd800 && n<=0xdfff)) return NULL;
        }
    }
    char *s=type==F32 ? floating((float)decimal(q)) :
        type==F64 ? floating(decimal(q)) : exact(q);
    V *out=(type==DECIMAL_VALUE && s && strchr(s,'/')) ? NULL : pack(type,s);
    free(s); return out;
}
V *numeric_literal(const char *s) {
    mpq_t q,i; mp_rat_init(&q); mp_rat_init(&i);
    V *out=parse(&q,s) ? result(NUMBER,&q,&i) : NULL;
    mp_rat_clear(&q); mp_rat_clear(&i); return out;
}
char *numeric_text(const V *v) {
    if (!v || !v->domain) return dupstr("NULL");
    if ((v->domain==NUMERIC_LABEL || v->domain==BRIDGE_TEXT) && !v->dict) {
        char *label=allocate(v->n+1);
        if (v->n) memcpy(label,v->data,v->n);
        return label;
    }
    if (v->domain==DOMAIN_ID && number(v)==STREAM_VALUE) return dupstr("STREAM");
    if (v->domain==BOOL_VALUE) return dupstr(number(v)?"TRUE":"FALSE");
    if (v->domain==DOMAIN_ID && number(v)==MAP) return dupstr("DREAM");
    if (v->domain==DOMAIN_ID && number(v)==FIFO_VALUE) return dupstr("FIFO");
    if (v->domain==DOMAIN_ID && number(v)==CODE) return dupstr("CELL_CODE");
    if (v->domain==DOMAIN_ID && number(v)<=COMPLEX_VALUE && names[number(v)])
        return dupstr(names[number(v)]);
    if (v->domain==CHAR_VALUE) {
        unsigned n=(unsigned)number(v);
        char *s=allocate(5);
        int k=n<128?0:n<2048?1:n<65536?2:3;
        for (int j=k;j>0;--j) { s[j]=(char)(128|(n&63)); n>>=6; }
        s[0]=(char)(n|(k==0?0:k==1?192:k==2?224:240)); return s;
    }
    if (scalar(v) && extended(v)) {
        char *s=dupstr((char *)v->data), *p=strchr(s,',');
        if (!p) return s;
        *p++=0;
        char *out=allocate(v->n+3);
        if (!strcmp(s,"0")) sprintf(out,"%si",p);
        else sprintf(out,"%s%s%si",s,*p=='-'?"":"+",p);
        free(s); return out;
    }
    char *s=allocate(32); snprintf(s,32,"%llu",(unsigned long long)number(v)); return s;
}

static bool bits(int op,int type,mp_rat a,mp_rat b,mp_rat out) {
    if (!mp_rat_is_integer(a) || !mp_rat_is_integer(b)) return false;
    mp_int x=N(a),y=N(b),z=N(out);
    if (op==INVERT) {
        mp_int_neg(x,z); mp_int_sub_value(z,1,z); return true;
    }
    if (op==SHL || op==SHR || op==ROL || op==ROR) {
        mp_small k;
        if (mp_int_compare_zero(y)<0) return false;
        if (op==ROL || op==ROR) {
            int w=width(type);
            if (!w) return false;
            mp_int_mod_value(y,w,&k);
            if (op==ROR) k=(w-k)%w;
            mp_int_expt_value(2,w,y); mp_int_mod(x,y,x);
            mp_int_mul_pow2(x,k,z);
            mp_int_div_pow2(x,w-k,y,NULL);
            mp_int_add(z,y,z);
        } else {
            if (mp_int_to_int(y,&k)!=MP_OK || k>33000) return false;
            if (op==SHL) mp_int_mul_pow2(x,k,z);
            else {
                mp_int_div_pow2(x,k,z,y);
                if (mp_int_compare_zero(x)<0 && mp_int_compare_zero(y)) mp_int_sub_value(z,1,z);
            }
        }
        return true;
    }
    int len=(int)(mp_int_binary_len(x)+mp_int_binary_len(y)+2);
    unsigned char *l=allocate(len), *r=allocate(len);
    int nl=(int)mp_int_binary_len(x), nr=(int)mp_int_binary_len(y);
    memset(l,mp_int_compare_zero(x)<0?255:0,len);
    memset(r,mp_int_compare_zero(y)<0?255:0,len);
    mp_int_to_binary(x,l+len-nl,nl);
    mp_int_to_binary(y,r+len-nr,nr);
    for (int j=0;j<len;++j)
        l[j]=op==BIT_AND ? l[j]&r[j] : op==BIT_OR ? l[j]|r[j] : l[j]^r[j];
    bool ok=mp_int_read_binary(z,l,len)==MP_OK;
    free(l); free(r); return ok;
}
static V *problem(const V *a,const V *b,int id,int why) {
    V *out=copy(a), *record=map(OBJECT), *left=copy(a), *right=copy(b);
    drop(left->anomaly); left->anomaly=NULL;
    drop(right->anomaly); right->anomaly=NULL;
    const char *reason=why==ZERO_DIVISOR ? (id==MOD ? "MODULO_BY_ZERO" : "DIVISION_BY_ZERO") :
                       why==RANGE_ERROR ? "OUT_OF_RANGE" : "INVALID_OPERAND";
    const char *operation=id==DIV ? "DIV" : id==MOD ? "MOD" : id==ADD ? "ADD" :
        id==SUB ? "SUB" : id==MUL ? "MUL" : id==CAST ? (why==ZERO_DIVISOR ? "RATIONAL" : "CAST") : "NUMERIC";
    put(record,num(CHANNEL,4),blob(NUMERIC_LABEL,reason,strlen(reason)));
    put(record,num(CHANNEL,5),blob(NUMERIC_LABEL,operation,strlen(operation)));
    set(record,1,index_key(why)); set(record,2,num(PRIMITIVE,id));
    put(record,num(CHANNEL,1),left); put(record,num(CHANNEL,2),right);
    inherit(out,b); push_anomaly(out,record); return out;
}
static bool complex_value(const V *v) {
    return scalar(v) && (v->domain==COMPLEX_VALUE || v->domain==IMAGINARY_VALUE ||
        (extended(v) && strchr((char *)v->data,',')));
}
V *numeric_op(uint64_t op,const V *left,const V *right,int cast) {
    mpq_t q[10];
    for (int j=0;j<10;++j) mp_rat_init(q+j);
    mp_rat a=q,b=q+1,c=q+2,d=q+3,r=q+4,i=q+5,t=q+6,u=q+7,h=q+8,k=q+9;
    int x=left && left->domain ? (int)left->domain : NUMBER;
    int y=right && right->domain ? (int)right->domain : NUMBER;
    int type=x==y || y==NUMBER ? x : x==NUMBER ? y : NUMBER;
    bool complex=complex_value(left)||complex_value(right);
    int why=BAD_ARGUMENT;
    V *v=NULL;
    bool valid=unpack(left,a,b) && unpack(right,c,d);
    if (op>=EQ && op<=LE) {
        bool missing=!left || !right || !left->domain || !right->domain;
        int cmp=valid ? mp_rat_compare(a,c) : 0;
        bool same=valid && !missing ? !cmp && !mp_rat_compare(b,d) : equal(left,right,false);
        if (op==EQ || op==NE) v=num(BOOL_VALUE,op==EQ ? same : !same);
        else if (!valid || missing || complex) v=null_value();
        else v=num(BOOL_VALUE,op==GT ? cmp>0 : op==LT ? cmp<0 : op==GE ? cmp>=0 : cmp<=0);
        goto finish;
    }
    if (!valid) goto finish;
    if (op==ADD && right && !right->domain) { v=copy(left); goto done; }
    if (op==CAST && complex) goto finish;
    if (complex && op==MOD) goto finish;
    if ((op==DIV || op==MOD || (op==CAST && cast==RATIONAL && right)) &&
        !mp_rat_compare_zero(c) && !mp_rat_compare_zero(d)) {
        why=ZERO_DIVISOR; goto finish;
    }
    if (op==CAST) {
        type=cast;
        if (cast==COMPLEX_VALUE) { mp_rat_copy(a,r); mp_rat_copy(c,i); }
        else if (cast==IMAGINARY_VALUE) mp_rat_copy(a,i);
        else if (right) mp_rat_div(a,c,r);
        else mp_rat_copy(a,r);
    } else if (op==REAL_PART || op==IMAG_PART) {
        type=NUMBER; mp_rat_copy(op==REAL_PART?a:b,r);
    } else if (op==ABS_VALUE) {
        type=NUMBER;
        if (!complex) mp_rat_abs(a,r);
        else {
            mp_rat_mul(a,a,t); mp_rat_mul(b,b,u); mp_rat_add(t,u,h);
            mp_int_sqrt(N(h),N(r)); mp_int_sqrt(D(h),D(r));
            mp_rat_mul(r,r,k);
            if (mp_rat_compare(k,h)) {
                char *s=floating(hypot(decimal(a),decimal(b)));
                if (s) v=pack(F64,s);
                free(s); goto finish;
            }
        }
    } else if (op==INVERT && x==BOOL_VALUE) v=num(BOOL_VALUE,!mp_rat_compare_zero(a));
    else if (op==NEG || (op==INVERT && !width(x))) {
        mp_rat_neg(a,r); mp_rat_neg(b,i);
    } else if (op==CONJ) { mp_rat_copy(a,r); mp_rat_neg(b,i); }
    else if ((op>=BIT_AND && op<=ROR) || op==ROL || op==INVERT) {
        if (op>=SHL || op==ROL) type=x;
        if ((!width(x) && x!=NUMBER && x!=BOOL_VALUE) ||
            (!width(y) && y!=NUMBER && y!=BOOL_VALUE)) goto finish;
        if (complex || !bits((int)op,type,a,c,r)) goto finish;
    } else if (!complex && (type==F32 || type==F64)) {
        double l=decimal(a), m=decimal(c);
        if (type==F32) { l=(float)l; m=(float)m; }
        if (!m && (op==DIV || op==MOD)) { why=ZERO_DIVISOR; goto finish; }
        double z=op==ADD?l+m:op==SUB?l-m:op==MUL?l*m:op==DIV?l/m:fmod(l,m);
        char *s=floating(type==F32?(float)z:z);
        v=pack(type,s); free(s); why=RANGE_ERROR; goto finish;
    } else if (op==ADD || op==SUB) {
        if (op==ADD) { mp_rat_add(a,c,r); mp_rat_add(b,d,i); }
        else { mp_rat_sub(a,c,r); mp_rat_sub(b,d,i); }
    } else if (op==MOD && !complex) {
        mp_rat_div(a,c,t); mp_rat_decompose(t,N(k),u); mp_rat_mul(u,c,r);
    } else if (op==MUL || op==DIV) {
        if (x==IMAGINARY_VALUE && y==IMAGINARY_VALUE) type=NUMBER;
        mp_rat_mul(a,c,t); mp_rat_mul(b,d,u);
        mp_rat_mul(b,c,h); mp_rat_mul(a,d,k);
        if (op==MUL) { mp_rat_sub(t,u,r); mp_rat_add(h,k,i); }
        else {
            mp_rat_add(t,u,r); mp_rat_sub(h,k,i);
            mp_rat_mul(c,c,t); mp_rat_mul(d,d,u); mp_rat_add(t,u,h);
            mp_rat_div(r,h,r); mp_rat_div(i,h,i);
        }
    } else goto finish;
    if (!v) v=result(type,r,i);
    why=RANGE_ERROR;
finish:
    if (!v) v=problem(left,right,(int)op,why);
    else { inherit(v,left); inherit(v,right); }
done:
    for (int j=0;j<10;++j) mp_rat_clear(q+j);
    return v;
}
