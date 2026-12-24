#!/bin/bash
# NASA kaynak kodunu WebAssembly'ye derler ve public/programs altina yazar.
# Gerekenler: etkin emsdk (EMSDK degiskeni), gcc, make, python3, node.
# Kullanim: WORK=/tmp/heasarc-build bash programs/build.sh
set -e
export HERE="$(cd "$(dirname "$0")" && pwd)" WORK="${WORK:-/tmp/heasarc-build}"
OUT="$HERE/../public/programs"; B=https://heasarc.gsfc.nasa.gov/FTP
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
mkdir -p "$WORK" "$OUT/help" "$OUT/pimms"; cd "$WORK"
get() { local f; f="$(basename "$1")"; [ -s "$f" ] || curl -fsSL --retry 3 -o "$f" "$1" || { echo "indirilemedi: $1" >&2; exit 1; }; }

# --- kaynaklar (arsivden, tek tek)
get $B/software/fitsio/c/cfitsio-4.8.0.tar.gz
get $B/software/tools/pimms4_15b.tar.gz
get $B/software/tools/viewing3_4d.tar.gz
get https://www.netlib.org/f2c/src.tgz
get https://www.netlib.org/f2c/libf2c.zip
mkdir -p mcc; for f in xsctns totlxs sigism; do [ -s mcc/$f.for ] || curl -fsSL --retry 3 -o mcc/$f.for $B/software/ism_xsections/mccammon/$f.for; done
[ -d hea ] || node "$HERE/fetch-heasoft.mjs" heacore/{ape,heainit,heaio,heautils}/ heatools/ft{list,stat,copy,select,calc,sort,verify,keypar,diff,pixcalc,merge,append,checksum,create,delhdu,delrow,insert,paste,imgcreate,edit,imgcalc,imgmerge,meld,mgtime,leapsec,cmpheap}/ heatools/fthedit/ heatools/help/
mkdir -p hea/heatools/ftsort; if [ ! -s hea/heatools/ftsort/mergesort.c1 ]; then curl -fsSL --retry 3 -o /tmp/mergesort.c1 $B/software/lheasoft/release/src/heatools/ftsort/mergesort.c1 && cp /tmp/mergesort.c1 hea/heatools/ftsort/mergesort.c1; fi


rm -rf o cfitsio-4.8.0 pimms viewing src libf2c; mkdir -p o/{cf,hea,tools,f2c,for} pimms viewing
tar xzf cfitsio-4.8.0.tar.gz; tar xzf pimms4_15b.tar.gz -C pimms; tar xzf viewing3_4d.tar.gz -C viewing; tar xzf src.tgz
python3 -c "import zipfile; zipfile.ZipFile('libf2c.zip').extractall('libf2c')"
link() { o=$1; shift; emcc -O2 -w -std=gnu89 -Wno-incompatible-function-pointer-types -Wno-return-mismatch "$@" -o "$OUT/$o.js" -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=4MB -sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=1 \
  -sINVOKE_RUN=0 -sMODULARIZE=1 -sEXPORT_NAME=createProgram -sENVIRONMENT=web,worker,node -sEXPORTED_RUNTIME_METHODS=FS,callMain,ENV; }

# --- CFITSIO: wasm32, 32 bitlik kucuk sonlu bir makinedir
sed -i 's/^#elif defined(__i386) /#elif defined(__wasm32__) || defined(__i386) /' cfitsio-4.8.0/fitsio2.h
(cd cfitsio-4.8.0; ls *.c) | grep -vE 'f77_wrap|drvrsmem|drvrgsiftp|windumpexts|iter_|vmsieee' |
  xargs -P4 -I{} emcc -O2 -sUSE_ZLIB=1 -w -DHAVE_UNISTD_H -DHAVE_FTRUNCATE -DHAVE_POSIX_STRERROR -Icfitsio-4.8.0 -c cfitsio-4.8.0/{} -o o/cf/{}.o

# --- HEASoft cekirdegi ve ft* araclari
sed -i 's/^void do_filesort(/int do_filesort(/' hea/heatools/ftsort/ftsort.c
H=hea/heacore
list() { sed -n '/^HD_LIBRARY_SRC_c/,/^$/p' "$1/Makefile" | grep -oE '[A-Za-z0-9_]+\.c' | sed "s#^#$1/#"; }
{ list $H/ape/src; list $H/heautils; echo $H/heaio/headas_stdio.c; echo $H/heainit/headas_init.c; } | grep -vE 'FFTW3|f77_wrap' |
  xargs -P4 -I{} sh -c 'emcc -O2 -w -std=gnu89 -D_GNU_SOURCE -DHAVE_UNISTD_H -include '"$HERE"'/cfortran.h -D__CFORTRAN_LOADED -I'$H'/ape/include -I'$H'/heaio -I'$H'/heautils -I'$H'/heainit -Icfitsio-4.8.0 -c {} -o o/hea/$(basename {}).o'
python3 "$HERE/heatools.py"
link heatools -sUSE_ZLIB=1 "$HERE/dispatch.c" o/tools/*.o o/hea/*.o o/cf/*.o

# --- f2c ve Fortran calisma kutuphanesi (alt programlar wasm'de tek imzali olmali)
(cd src; cp makefile.u Makefile; make -s CFLAGS="-O -w -std=gnu89" >/dev/null 2>&1)
cd libf2c; cp f2c.h0 f2c.h; cp signal1.h0 signal1.h; cp sysdep1.h0 sysdep1.h; rm -f ctype.h ctype.c
printf '#define IEEE_8087\n#define Arith_Kind_ASL 1\n#define Double_Align\n' > arith.h
sed -i 's/typedef long int /typedef int /; s/typedef unsigned long int uinteger/typedef unsigned int uinteger/' f2c.h
sed -i 's/#include "ctype.h"/#include <ctype.h>/' *.c
perl -0pi -e 's/\b(VOID|void)\s+(s_cat|s_copy|getenv_|getarg_)\s*\(/int $2(/g; s/^\s*(VOID|void)\s*\n(\s*#ifdef KR_headers\s*\n)?(s_cat|getenv_)/ int\n$2$3/mg' s_cat.c s_copy.c getenv_.c getarg_.c
printf '#include "f2c.h"\ninteger system_(char *s, ftnlen n){ return -1; }\n' > system_.c
ls *.c | grep -vE 'arithchk|pow_qq|qbit|signal_|s_paus|lbitshft|dtime|etime|uninit|signbit|ftell64|fseek64' |
  xargs -P4 -I{} emcc -O2 -w -std=gnu89 -DWANT_LEAD_0 -DSkip_f2c_Undefs -DNO_TRUNCATE -DUSE_CLOCK -I. -c {} -o ../o/f2c/{}.o
cd ..; emar rcs o/libf2c.a o/f2c/*.o; F2C="$WORK/src/f2c -w -Nn802 -Nx800 -Nc200 -A"; L="-Ilibf2c o/libf2c.a"

# --- PIMMS
cd pimms/source; cp linux.sys sys.f
sed -i "s#'/local[^']*/data'#'/pimms/data'#; s#'/local[^']*/models'#'/pimms/models'#" sitespec.inc
sed -i -E 's/(call EPIC_PN(_TM)?\( *results, *n_res), *special *\)/\1 )/I' pms_specl.f   # fazla arguman
python3 - <<'P'
s=open('nicer_limit.f').read(); l="        character*77 xw_strng\n"; k="        character*10 bounds( n_res_fixed )\n"
open('nicer_limit.f','w').write(s.replace(l,"",1).replace(k,k+l,1))   # DATA'dan sonra gelen bildirim
P
mkdir -p one; cat $(ls *.f | grep -vE '^(xsing|ahmake)\.f$') > one/pimms.f; cp *.inc one; (cd one; $F2C pimms.f >/dev/null 2>&1); cd ../..
link pimms pimms/source/one/pimms.c $L
python3 - "$OUT/pimms" <<'P'
import gzip,json,os,sys,re
out=sys.argv[1]; idx={}
# Model tablolarindan yalnizca Gunes bollugu (1.0) alinir; tamami 184 MB.
src=[('data',f) for f in os.listdir('pimms/data')]+[('models',f) for f in os.listdir('pimms/models') if f.endswith('.idx') or re.match(r'(apec|rs|mekal)10_',f)]
for d,f in sorted(src):
    os.makedirs(f'{out}/{d}',exist_ok=True); b=open(f'pimms/{d}/{f}','rb').read(); idx[f'{d}/{f}']=len(b)
    open(f'{out}/{d}/{f}.gz','wb').write(gzip.compress(b,9,mtime=0))
b=open('pimms/source/pimms.hlp','rb').read(); idx['data/pimms.hlp']=len(b); open(f'{out}/data/pimms.hlp.gz','wb').write(gzip.compress(b,9,mtime=0))
json.dump(idx,open(f'{out}/files.json','w'))
P

# --- viewing
cd viewing; cp linux.sys sys.f; sed -i "s#'/local[^']*'#'/viewing'#" sitespec.inc
sed 's/ark_date_(/ark_date__(/; s/^void ark/int ark/; s/^}$/ return 0;}/' ark_date.lin > ark_date.c
mkdir -p one; cat *.f > one/viewing.f; cp *.inc one; (cd one; $F2C viewing.f >/dev/null 2>&1); cd ..
link viewing viewing/one/viewing.c viewing/ark_date.c $L

# --- McCammon sogurma kesitleri
for f in xsctns totlxs sigism; do sed 1,4d mcc/$f.for | tr -d '\r'; done > o/for/mcc.f; (cd o/for; $F2C mcc.f >/dev/null 2>&1)
link ismabs "$HERE/ismabs.c" o/for/mcc.c $L

# --- parametre dosyalari, veri ve kilavuzlar
python3 - "$OUT" <<'P'
import glob,json,os,shutil,sys
out=sys.argv[1]; pf={}
for p in sorted(glob.glob('hea/heatools/ft*/ft*.par')):
    n=os.path.basename(p)
    if os.path.exists(f'o/tools/{n[:-4]}__{n[:-4]}.c.o'): pf[n]=open(p,encoding='latin1').read()
seed={f'/syspfiles/{k}':v for k,v in pf.items()}
for f in('view_mssn.lst','moon_mssn.lst','swift_pole.dat'): seed[f'/viewing/{f}']=open(f'viewing/{f}',encoding='latin1').read()
json.dump(seed,open(f'{out}/seed.json','w'))
for p in glob.glob('hea/heatools/*/*.html'):
    n=os.path.basename(p)
    if n[:-5]+'.par' in pf or '/help/' in p: shutil.copy(p,f'{out}/help/{n}')
P
du -sh "$OUT"; ls "$OUT"
