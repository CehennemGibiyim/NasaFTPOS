import subprocess,glob,os,re,collections
from concurrent.futures import ThreadPoolExecutor as TP
os.chdir(os.environ['WORK']); H='hea/heacore'; C=os.getcwd()+'/cfitsio-4.8.0'
INC=f'-I{H}/ape/include -I{H}/heaio -I{H}/heautils -I{H}/heainit -I{C} -include '+os.environ['HERE']+'/cfortran.h -D__CFORTRAN_LOADED'
T={}
for d in sorted(glob.glob('hea/heatools/ft*/')):
    t=d.split('/')[-2]; 
    if t in('ftverify','ftcoco','ftconvert','ftversion','ftimgcalc','ftimgmerge'): continue
    c=[f for f in glob.glob(d+'*.c')]
    if c: T[t]=c
U=C+'/utilities/'
T['fitsverify']=[U+f for f in('ftverify.c','fvrf_data.c','fvrf_file.c','fvrf_head.c','fvrf_key.c','fvrf_misc.c')]
T['fitscopy']=[U+'fitscopy.c']; T['imcopy']=[U+'imcopy.c']; T['fpack']=[U+'fpack.c',U+'fpackutil.c']; T['funpack']=[U+'funpack.c',U+'fpackutil.c']
for q in('pget','pset','plist','punlearn'): T[q]=[f'{H}/ape/src/{q}/{q}.c']
nm=os.environ['EMSDK']+'/upstream/bin/llvm-nm'
def comp(a):
    t,f,ren=a; o=f'o/tools/{t}__{os.path.basename(f)}.o'
    std='-DSTANDALONE' if t=='fitsverify' else ''
    r=subprocess.run(f'emcc -O2 -w -std=gnu89 -D_GNU_SOURCE -Df2cFortran {std} -Dmain=main_{t} {ren} {INC} -I{U} -I{os.path.dirname(f)} -c {f} -o {o}',shell=True,capture_output=True,text=True)
    if r.returncode: print(t,f,'\n'.join(l[:200] for l in r.stderr.split('\n') if 'error' in l)[:600])
    return t,o
os.makedirs('o/tools',exist_ok=True); [os.remove(x) for x in glob.glob('o/tools/*')]
def allc(ren): 
    with TP(4) as p: return list(p.map(comp,[(t,f,ren.get(t,'')) for t,fs in T.items() for f in fs]))
def syms(r):
    d=collections.defaultdict(set)
    for t,o in r:
        if not os.path.exists(o): continue
        for l in subprocess.run([nm,'--defined-only','-g',o],capture_output=True,text=True).stdout.split('\n'):
            p=l.split()
            if len(p)==3 : d[p[2]].add(t)
    return d
r=allc({}); d=syms(r)
core=subprocess.run(f'{nm} --defined-only -g o/hea/*.o o/cf/*.o',shell=True,capture_output=True,text=True).stdout
core={l.split()[2] for l in core.split('\n') if len(l.split())==3}
ren={t:' '.join(f'-D{s}={t}_{s}' for s,ts in d.items() if t in ts and (len(ts)>1 or s in core) and not s.startswith('main_')) for t in T}
print({t:v.count('-D') for t,v in ren.items()})
r=allc(ren)
ok=[t for t in T if any('main_'+t in s or s=='__main_argc_argv' for s in syms([x for x in r if x[0]==t]))]
print('ok',ok,'missing',set(T)-set(ok))
