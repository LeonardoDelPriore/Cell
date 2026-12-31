/* Data literals are compiled once, including any RNA payload. */
static V *register_key(Parser *p) {
    Symbol *s=intern(p,&p->u->labels,p->word);
    next(p); return index_key(s->id);
}
static V *register_operand(Parser *p) {
    if (take(p,"(")) { V *v=expression(p); need(p,")"); return v; }
    if (isdigit((unsigned char)p->word[0]) || p->word[0]=='-') return expression(p);
    V *args=map(MAP); append(args,register_key(p)); return op(REG,args);
}
static char *json_string(Parser *p) {
    size_t n=0,cap=64;
    char *s=allocate(cap);
    if (!is(p,"\"")) { error(p,"stringa JSON"); return s; }
    while (*p->p && *p->p!='"') {
        char ch=*p->p++;
        if ((unsigned char)ch<32) { error(p,"controllo JSON"); break; }
        if (ch=='\\') {
            const char *esc="\"\\/bfnrt", *at_escape=strchr(esc,*p->p);
            if (!*p->p || !at_escape) { error(p,"escape JSON"); break; }
            ++p->p; ch="\"\\/\b\f\n\r\t"[at_escape-esc];
        }
        if (n+1>=cap) { char *tmp=allocate(cap*=2); memcpy(tmp,s,n); free(s); s=tmp; }
        s[n++]=ch;
    }
    if (*p->p!='"') error(p,"fine stringa JSON");
    else { ++p->p; next(p); }
    return s;
}
static V *json_node(Parser *p,unsigned depth,bool asset) {
    if (depth>32 || p->u->error) { error(p,"profondita JSON"); return null_value(); }
    if (take(p,"{")) {
        V *obj=map(asset && depth ? DATA_RECORD : MAP);
        if (!is(p,"}")) do {
            char *name=json_string(p);
            V *key;
            if (asset && depth) key=blob(BRIDGE_TEXT,name,strlen(name));
            else {
                key=system_field(name);
                if (!key) key=num(CHANNEL,intern(p,&p->u->labels,name)->id);
            }
            free(name); need(p,":");
            V *value=json_node(p,depth+1,asset);
            if (get(obj,key)) error(p,"campo JSON duplicato");
            put(obj,key,value);
        } while (take(p,","));
        need(p,"}");
        V *type=num(CHANNEL,65552), *code=num(CHANNEL,4);
        V *tag=get(obj,type), *body=get(obj,code);
        if (tag && tag->domain==BRIDGE_TEXT && tag->n==3 && !memcmp(tag->data,"RNA",3) &&
            body && body->domain==BRIDGE_TEXT && !p->u->error) {
            char *text=allocate(body->n+1); memcpy(text,body->data,body->n);
            Parser inner={.u=p->u,.path=p->path,.line=p->line,.p=text,.depth=p->depth+1};
            V *kernel=map(CODE);
            if (inner.depth>16) error(p,"profondita RNA");
            next(&inner);
            while (inner.word[0]) append(kernel,instruction(&inner));
            if (!kernel->n) error(p,"RNA vuoto");
            put(obj,copy(code),kernel); free(text);
        }
        drop(type); drop(code); return obj;
    }
    if (take(p,"[")) {
        V *list=map(asset ? MAP : DATA_LIST);
        if (!is(p,"]")) do { V *v=json_node(p,depth+1,asset); set(list,list->n+(asset?0:1),v); } while (take(p,","));
        need(p,"]"); return list;
    }
    if (is(p,"\"")) {
        char *s=json_string(p);
        V *v=(*s=='-' || isdigit((unsigned char)*s)) ? numeric_literal(s) : NULL;
        if (!v) v=blob(BRIDGE_TEXT,s,strlen(s));
        free(s); return v;
    }
    if (take(p,"true")) return num(BOOL_VALUE,1);
    if (take(p,"false")) return num(BOOL_VALUE,0);
    if (take(p,"null")) return null_value();
    V *v=numeric_literal(p->word);
    if (!v) { error(p,"valore JSON"); return null_value(); }
    next(p); return v;
}
static V *json_data(Parser *p) {
    if (!take(p,"JSON")) return json_node(p,0,false);
    if (is(p,"{") || is(p,"[")) return json_node(p,0,false);
    if (!is(p,"'")) { error(p,"nome JSON"); return null_value(); }
    const char *end=strchr(p->p,'\'');
    if (!end || end-p->p>=WORD || strcspn(p->p,"/\\:\n")<(size_t)(end-p->p)) {
        error(p,"nome JSON locale"); return null_value();
    }
    char path[1400];
    size_t dir=0;
    for (size_t i=0;p->path[i];i++) if (p->path[i]=='/' || p->path[i]=='\\') dir=i+1;
    if (dir+WORD>=sizeof path) { error(p,"percorso JSON"); return null_value(); }
    snprintf(path,sizeof path,"%.*s%.*s",(int)dir,p->path,(int)(end-p->p),p->p);
    p->p=end+1; next(p);
    FILE *f=fopen(path,"rb");
    if (!f) { error(p,"apertura JSON"); return null_value(); }
    char *s=allocate(CELL_LIMIT+1);
    size_t n=fread(s,1,CELL_LIMIT+1,f);
    if (ferror(f) || n>CELL_LIMIT || memchr(s,0,n)) error(p,"file JSON");
    fclose(f);
    Parser asset={.u=p->u,.path=path,.line=1,.p=s};
    next(&asset);
    V *value=json_node(&asset,0,true);
    if (asset.word[0]) error(&asset,"dati extra JSON");
    free(s); return value;
}
