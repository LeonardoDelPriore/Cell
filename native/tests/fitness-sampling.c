#include "cell.h"
#ifdef NDEBUG
#undef NDEBUG
#endif
#include <assert.h>

/* Link a deterministic clock in this test only. Baseline first, then
   one isolated spike or a sustained slowdown on every candidate. */
static unsigned calls;
static bool persistent;
uint64_t fitness_cpu_us(void) {
    unsigned sample=calls++/2;
    return calls%2==0 && (sample==1 || (persistent && sample>1)) ? 46875 : 0;
}

int main(void) {
    V *program=compile_file("examples/fitness-rete.cell",".");
    assert(program);
    V *image=birth(program);
    for (int i=0;i<2;++i) {
        persistent=i!=0;
        calls=0;
        V *report=map(MAP), *selected=network_variant(image,10000,report);
        assert(number(at(report,1))==(persistent ? 0 : 3));
        assert((selected!=NULL)==!persistent);
        assert(calls==(persistent ? 20u : 12u));
        drop(selected); drop(report);
    }
    drop(image); drop(program);
    return 0;
}
