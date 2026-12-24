import fs from 'fs';import path from 'path';
const B='https://heasarc.gsfc.nasa.gov/FTP/software/lheasoft/release/src/';let n=0,by=0;
const skip=/(^|\/)(BUILD_DIR|tests?|unit_test|ref|expected|autom4te.cache|perl|win|tcl|tk|docs?|examples?)\/$/;
const ls=async p=>{const t=await(await fetch(B+p)).text();return [...t.matchAll(/alt="\[[^\]]*\]"> <a href="([^"\/?][^"]*)">[^<]*<\/a>\s*(\S+ \S+)?\s+(\S+)/g)].map(m=>m[1])};
async function go(p){for(const e of await ls(p)){if(e.endsWith('/')){if(!skip.test('/'+e))await go(p+e);continue}
 if(!/\.(c|h|cc|cpp|cxx|hh|par|html|y|l|txt|in|mdb|tpl|for|f|inc)$/.test(e)&&!/^(Makefile|README)/.test(e))continue;
 const o='hea/'+p+e;if(fs.existsSync(o))continue;fs.mkdirSync(path.dirname(o),{recursive:true});const b=Buffer.from(await(await fetch(B+p+e)).arrayBuffer());fs.writeFileSync(o,b);n++;by+=b.length}}
for(const p of process.argv.slice(2)){await go(p)}console.log(n,'files',by);
