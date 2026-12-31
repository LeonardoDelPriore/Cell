/* Paths belong to the host. A Kernel can neither name nor replace a file.
   Commit only a single complete STREAM after the scheduler has settled. */
typedef struct { V *text; unsigned count; } Storage;
static void capture_text(const V *cell,const V *port,const V *value,void *user) {
    (void)cell; (void)port;
    Storage *out=user;
    if (++out->count!=1 || value->domain!=STREAM_VALUE) return;
    for (size_t i=0;i<COUNT(value);i++)
        if (VAL(value,i)->domain!=CHAR_VALUE || !number(VAL(value,i))) return;
    out->text=copy(value);
}
static int storage_run(V *program,const char *input,const char *output_path) {
    Storage result={0};
    CellDriver driver={"STORAGE_WRITE",capture_text,&result};
    V *image=birth(program), *port=index_key(1);
    bool ok=image!=NULL;
    if (ok && strcmp(input,"-")) {
        FILE *file=fopen(input,"rb");
        char *data=allocate(CELL_LIMIT+1);
        size_t n=file ? fread(data,1,CELL_LIMIT+1,file) : 0;
        ok=file && !ferror(file) && n<=CELL_LIMIT && !memchr(data,0,n);
        if (file) fclose(file);
        V *text=ok ? machine_string(data) : NULL;
        ok=text && device_push(image,"STORAGE_READ",port,text)>0;
        drop(text); free(data);
    }
    if (ok) ok=run_devices(image,2000000,(Hooks){output,alarm_event,NULL},&driver,1)==0;
    if (ok && strcmp(output_path,"-")) {
        ok=result.count==1 && result.text;
        if (ok) {
            char *text=device_text(result.text);
            FILE *dest=fopen(output_path,"wbx");
            ok=dest && fwrite(text,1,strlen(text),dest)==strlen(text);
            if (dest && fclose(dest)) ok=false;
            if (dest && !ok) remove(output_path);
            free(text);
        }
    }
    if (!ok) fputs("Storage: check input, single STREAM, turn budget and new output path\n",stderr);
    drop(result.text); drop(port); drop(image);
    return ok ? 0 : 1;
}
