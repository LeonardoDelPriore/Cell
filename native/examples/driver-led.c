/* Link against cell_genome. Replace write_led with the board-specific call. */
#include "cell.h"
#include <stdio.h>
#include <inttypes.h>

typedef struct { unsigned count; uint64_t level; } Led;
static void write_led(const V *cell,const V *port,const V *value,void *context) {
    Led *led=context;
    led->level=number(value);
    ++led->count;
    printf("LED cell=%" PRIu64 " port=%" PRIu64 " level=%" PRIu64 "\n",
           number(at(cell,ID)),number(port),led->level);
}

int main(void) {
    Led led={0};
    CellDriver driver={"LED",write_led,&led};
    V *program=compile_file("native/examples/device-led.cell",".");
    V *image=program ? birth(program) : NULL;
    drop(program);
    if (!image) return 1;
    V *port=index_key(1);
    bool ok=run_devices(image,100,(Hooks){0},&driver,1)==0 && !led.count;
    for (unsigned i=0; i<3; ++i) {
        V *v=index_key(i*10);
        if (device_push(image,"NATURAL",port,v)!=1) ok=false;
        drop(v);
    }
    /* The FIFO owns its values after device_push. */
    if (run_devices(image,100,(Hooks){0},&driver,1)!=0 || led.count!=3 || led.level!=20) ok=false;
    drop(port);
    drop(image);
    return ok ? 0 : 1;
}
