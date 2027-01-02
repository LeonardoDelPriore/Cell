#ifndef CELL04_H
#define CELL04_H
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

/* Wire identifiers, independent of host integer size and enum layout. */
enum Domain {
    NIL=0, NUMBER=1, BYTE=2, INTEGER=3, MAP=4, PRIMITIVE=5, CODE=6,
    CELL_REF=7, TISSUE_REF=8, GENOME=9, PROGRAM=10, STATE_IMAGE=11,
    ORIGIN=12, REFERENCE=13, DOMAIN_ID=14, OBJECT=15, CHANNEL=16,
    DOMAIN_DEF=17, DEVICE=18, BOOL_VALUE=19, DURATION=20,
    BIT=21, UINT_VALUE, I8,I16,I32,I64,U8,U16,U32,U64,
    DECIMAL_VALUE,F32,F64,RATIONAL,CHAR_VALUE,IMAGINARY_VALUE,COMPLEX_VALUE,NUMERIC_LABEL,BRIDGE_TEXT,BRIDGE_JSON,FIFO_VALUE=41,STREAM_VALUE=42,DATA_LIST=43,DATA_RECORD=44
};
enum Field {
    DOMAINS=1, CELLS=2, TISSUES=3, LINKS=4, KERNELS=5, DREAM=6,
    SOURCE_ID=7, MEMBERS=8, ORDER=9, SOURCE=10, TARGET=11, PORT=12,
    INSTANCES=13, GENETICS=14, AGE=15, STATUS=16, PARENT=17, ID=18,
    INPUTS=19, OUTPUTS=20, SIGNALS=21, LAST=22, EXPERIENCES=23,
    ANCESTRY=24, CLOCK=25, ROUTES=26, ENDPOINT=27, PROGRAM_IMAGE=28,
    FRAME=29, CURSOR=30, READY=31, ORIGIN_ID=32, TISSUE_MEMORY=33,
    ORGANISM_MEMORY=34, ORDINAL=35, FITNESS_DATA=36, NEXT_ID=37, CONSUMED=38, EVENT_COUNT=39,
    SCHEMA=40, FIXED, PERMUTATIONS, BRANCHES, SLOT, RELATIVE, FEEDBACK, ANCHOR,
    LIVE_TISSUES, ACTION, SELECTED, MATERIAL, GAPS, EXPORT_GRAPH, WRAP, ROOT_REF, FORMAT, IMPORTED,
    WATCHES=100, TRACKS, PASSAGES, TURN, EMITTED, LISTEN_SCOPE, TEMPLATE_ID, DIRECT, DESTINATIONS, KEY_BOOK, SYMBOL, OVERRIDES, REWIRED, PRIOR_STATUS, ARRIVALS, DISABLED, REQUESTS, PROPOSED, RETIRED, IDLE_SINCE, FITNESS_RUNS, STARTED, REPLICA_OF, REPLICAS, NEXT_REPLICA, HOST_NAME, HOST_VERSION, PEERS, CLONE_TO, REMOTE_TO, LOOPS, LEARNING, WEIGHTS,
    DREAM_MODEL=140, DREAM_TOLERANCE, ASSESSMENT, LAST_LOAD, EVOLUTION, FLOW_IN, FLOW_OUT, TRANSIT, LIVE_FITNESS, FITNESS_TX, FITNESS_PC, FITNESS_DONE,
    TRACE_TIME
};
enum DreamField { DREAM_CHECKS=1, DREAM_CORRECT, DREAM_ANTICIPATED, DREAM_HITS,
                  DREAM_COMPUTED, DREAM_LAST };
enum Op {
    SET=1, ADD=2, SUB=3, MUL=4, DIV=5, MOD=6, ROL=7, IF=8,
    SLEEP=9, CONSUME=10, CLEAR_ANOMALY=11, CLONE=12, DELETE_KEY=13,
    CLEAR_KEY=14, DELAY=15, WAIT=16, READ_REG=17, WAKE=18,
    PIXELS=19, EACH=20, LOOKUP=21, APPEND=22, END_EACH=23, SOUND=24, SWAP=25, MERGE=26,
    EQ=30, NE=31, GT=32, LT=33, GE=34, LE=35, AND_OP=36, OR_OP=37,
    MEM=50, INPUT=51, OUTPUT=52, SIGNAL=53, KERNEL=54, ANOMALY=55,
    KERNELID=56, CELLID=57, PARENTID=58, AVAILABLE=59, DOMAIN=60,
    AGE_OF=61, STATE=62, REG=63, EXISTS=64, SIZE_OF=65, CAST=66, BIT_AND,BIT_OR,BIT_XOR,SHL,SHR,ROR,NEG,INVERT,ABS_VALUE,REAL_PART,IMAG_PART,CONJ,LEARN,CELL_VALUE,OBSERVE,
    PORT_OF,ADDRESS_OF,OPEN_KEYS,MOVE_KEY,BOOK_KEY,BOOK_COUNT,BOOK_POSITION,BOOK_VALUE,KEY_SET,OPEN_BOOK,LOCAL_PORT,TO_FIFO,TO_DREAM,PREV_STATE,NEXT_STATE,VETO,REQUEST,MACHINE_NAME,MACHINE_VERSION,
    TIME_NOW=101,CONCAT_TEXT,WRITE_DREAM,ADD_REGISTER,FOR_REG,NEXT_REG,ASSIGN_REG,MULTIPLY_REG,RNA_VALUE
};
enum { BIRTH=1, RUNNING=2, ASLEEP=3, CLONING=4, MIGRATION=5, FITNESS=6, APOPTOSIS=7, WAITING=8 };
enum { UNKNOWN_OP=1, ZERO_DIVISOR=2, RANGE_ERROR=3, BAD_ARGUMENT=4 };
typedef struct Value V;
typedef struct { V *key, *value; } Pair;
struct Value {
    uint64_t domain;
    bool dict;
    size_t n, cap;
    union { unsigned char *data; Pair *pairs; };
    V *anomaly;
};
typedef struct { unsigned char *data; size_t len, cap; } Buffer;
#define KEY(v,i) ((v)->pairs[i].key)
#define VAL(v,i) ((v)->pairs[i].value)
#define COUNT(v) ((v) && (v)->dict ? (v)->n : 0)
#define CELL_LIMIT (16u*1024u*1024u)
#define CELL_DEPTH 96
#define CELL_NODES 100000u

/* Constructors return owned values. put/set/append take ownership.
   get/at return borrowed pointers. No pointers are serialized. */
bool valid_reference(const V *v);
void *allocate(size_t bytes);
V *map(uint64_t domain);
V *blob(uint64_t domain, const void *bytes, size_t n);
V *num(uint64_t domain, uint64_t n);
V *index_key(uint64_t n);
V *null_value(void);
uint64_t number(const V *v);
V *copy(const V *v);
void drop(V *v);
bool equal(const V *a, const V *b, bool anomalies);
V *get(const V *v, const V *k);
V *at(const V *v, uint64_t k);
void put(V *v, V *key, V *value);
void set(V *v, uint64_t key, V *value);
void append(V *v, V *value);
void erase(V *v, const V *key);
void push_anomaly(V *v, V *record);
void inherit(V *v, const V *from);
bool encode(const V *v, bool file, Buffer *out);
V *decode(const void *data, size_t n, bool file);
V *load_binary(const char *path);
bool save_binary(const char *path, const V *v);
V *compile_file(const char *path, const char *root);
enum { PUSH_BACK=1, PUSH_FRONT, POP_BACK, POP_FRONT };
V *instance(const V *genome, uint64_t id, const V *mother);
V *pack_graph(V *s, const V *root, bool collective);
bool import_graph(V *s, const V *target, const V *packet, unsigned mode, unsigned wrap);
bool change_members(V *s, const V *target, const V *ref, unsigned action);
bool plan_order(V *t);
bool edit_order(V *t, const V *ref, unsigned action);
bool validate(const V *program);
/* Fresh, owned replacement or NULL to retain image. report is an optional MAP. */
V *network_variant(const V *image,uint64_t budget,V *report);
bool network_enabled(void);
/* Begin after device_push, log acknowledged exchanges, finish at idle.
   Finish consumes the sample. Drop it instead if the transport fails. */
V *network_begin(V *image);
void network_receipt(V *sample,const V *cell,const V *port,const V *input,const V *answer);
unsigned network_finish(V *image,V *sample);
typedef int (*NetworkBallot)(V *image,V *candidate,void *context);
int network_coordinate(V *image,V *sample,NetworkBallot ballot,void *context);
bool network_image_valid(const V *s);
bool network_vote(V *image,unsigned action,uint64_t tx,uint64_t pc);
#define CELL_VERSION "0.4.0-beta.4"
bool machine_identity(V *s,const char *name);
V *machine_string(const char *text);
V *cell_time(long long unix_ms);
extern const char *const cell_fields[];
bool remote_output(V *cell,const V *port,const V *value);
V *birth(const V *program);
V *birth_with_inlet(const V *program,uint64_t external);
bool dream_tolerance(V *image,double tolerance);
V *replicate(V *image, const V *mother);
bool send_input(V *cell, const V *key, const V *value);
typedef void (*Observer)(const V *cell, const V *port, const V *value, void *ctx);
typedef struct { Observer output, alarm; void *ctx; } Hooks;
/* Driver callbacks borrow values for the duration of the call. Push events
   between scheduler turns on the Machine thread. send_input copies the value. */
typedef struct { const char *name; Observer write; void *context; } CellDriver;
V *device_endpoint(const char *name);
const char *device_name(const V *cell);
bool device_source(const V *cell);
size_t device_push(V *image,const char *name,const V *port,const V *value);
int run_devices(V *image,uint64_t budget,Hooks hooks,const CellDriver *drivers,size_t count);
int replica_cli(int argc,char **argv,V *program,Hooks hooks);
int bridge_cli(int argc,char **argv,V *program,Hooks hooks);
/* Policy callbacks borrow the cell. mutate returns a borrowed compiled
   PROGRAM with one candidate cell; only its Kernel dictionary is used. */
typedef struct {
    unsigned (*propose)(const V *cell,void *ctx);
    const V *(*mutate)(const V *cell,void *ctx);
    void *ctx;
    uint64_t idle_ticks; /* zero disables idle collection */
} CellPolicy;
int run_policy(V *image,uint64_t budget,Hooks hooks,const CellPolicy *policy);
int run(V *image, uint64_t budget, Hooks hooks);
int network_run(V *image,uint64_t budget,Hooks hooks,V *sample);
const V *preferred(const V *memory, const V *key, const V *inputs);
double confidence(const V *episode);
bool define_domain(V *program, uint64_t id, uint64_t previous, const V *schema);
bool merge_domains(V *program, const V *source);
int numeric_domain(const char *s);
V *cell_character(const unsigned char **bytes);
V *numeric_literal(const char *s);
V *numeric_op(uint64_t op, const V *a, const V *b, int cast);
char *numeric_text(const V *v);
char *device_text(const V *v);
bool numeric_valid(const V *v);
#endif
