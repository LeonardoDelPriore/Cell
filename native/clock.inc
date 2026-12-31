/* Same absolute, rounded orbital boundaries as src/cellc/time.mjs. */
#include <time.h>
static const long long starts_ms[]={1641279278000LL,1672849048000LL,1704242316000LL,1735997286000LL,1767460538000LL,1798943556000LL,1830688093000LL,1862072005000LL,1893665543000LL,1925326063000LL,1956719471000LL};
static const char *starts_ticks[]={
    "30443407211726711834942824916016646983527187680327019",
    "31028981755055926764253242338924556786212911409920562",
    "31611282436141397342766896044644216820338596988785711",
    "32200292177301466618019912647296627292349988787380730",
    "32783890962517577102291918734200083950892993773054731",
    "33367856379052935248561232679563744714349017954473242",
    "33956672602831960769002050916977092683752015071837740",
    "34538799743361786243516574180333418224021270032703009",
    "35124815149445017080463944612443095261634274964586115",
    "35712072976808519439009193976829479339381037448293502",
    "36294376254695805998129931720805965669909021048377119"
};
static const char mean_ticks[]="585096904296909416318710680478931868638183336805010";
static V *calc(unsigned op,V *a,V *b) {
    V *r=numeric_op(op,a,b,0); drop(a); drop(b); return r;
}
static V *signed_number(long long n) {
    char text[32]; snprintf(text,sizeof text,"%lld",n); return numeric_literal(text);
}
static V *boundary(long long i) {
    if (i>=0 && i<=10) return numeric_literal(starts_ticks[i]);
    int j=i<0 ? 0 : 10;
    return calc(ADD,numeric_literal(starts_ticks[j]),calc(MUL,signed_number(i-j),numeric_literal(mean_ticks)));
}
static V *time_field(const V *v,unsigned id) {
    V *key=num(CHANNEL,65536+id), *item=get(v,key);
    drop(key); return item;
}
static bool is_time(const V *v) {
    return v && v->dict && time_field(v,1) && time_field(v,2) && time_field(v,3);
}
static V *instant(const V *v) {
    V *i=calc(SUB,calc(ADD,calc(MUL,copy(time_field(v,2)),index_key(1000000)),
        copy(time_field(v,1))),index_key(3429999996ULL));
    char *s=numeric_text(i); long long k=strtoll(s,NULL,10);
    drop(i); free(s);
    return calc(ADD,boundary(k),copy(time_field(v,3)));
}
V *cell_time(long long ms) {
    int i=0;
    while (i<10 && ms>=starts_ms[i+1]) ++i;
    long long year=i;
    if (ms<starts_ms[0] || i==10)
        year+=(ms-starts_ms[i])/((starts_ms[10]-starts_ms[0])/10);
    V *elapsed=calc(DIV,calc(ADD,calc(MUL,signed_number(ms),numeric_literal("1e47")),
        signed_number(ms<0 ? -2695623 : 2695623)),index_key(5391247));
    V *ticks=numeric_op(CAST,elapsed,NULL,DURATION);
    drop(elapsed);
    V *offset=calc(SUB,ticks,boundary(year));
    char *s=numeric_text(offset);
    if (*s=='-') {
        V *length=calc(SUB,boundary(year),boundary(year-1));
        offset=calc(ADD,offset,length); --year;
    }
    free(s);
    unsigned long long orbit=3429999996ULL+year;
    V *value=map(MAP);
    put(value,num(CHANNEL,65538),index_key(orbit/1000000));
    put(value,num(CHANNEL,65537),index_key(orbit%1000000));
    put(value,num(CHANNEL,65539),offset);
    return value;
}
static V *clock_now(void) {
    struct timespec t={0};
    timespec_get(&t,TIME_UTC);
    return cell_time((long long)t.tv_sec*1000+t.tv_nsec/1000000);
}
