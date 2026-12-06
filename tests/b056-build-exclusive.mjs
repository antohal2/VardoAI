import fs from 'node:fs/promises';import path from 'node:path';import {execFileSync} from 'node:child_process';
if(process.platform!=='darwin')throw Error('Quick Access native registration requires macOS');
if(!process.argv[2]||!path.isAbsolute(process.argv[2]))throw Error('Explicit isolated test output required');
const target=process.argv[2];
const candidates=[process.env.NODE_API_INCLUDE,path.resolve(path.dirname(await fs.realpath(process.execPath)),'../include/node'),'/opt/homebrew/include/node','/usr/local/include/node'].filter(Boolean);
let include;for(const dir of candidates){try{await fs.access(path.join(dir,'node_api.h'));include=dir;break}catch{}}
if(!include)throw Error('Build-time Node N-API headers unavailable; install Node development headers (not required at app runtime)');
await fs.mkdir(path.dirname(target),{recursive:true});
execFileSync('/usr/bin/clang',['-O2','-Wall','-Wextra','-Werror','-DNAPI_VERSION=8','-I',include,'-bundle','-undefined','dynamic_lookup','-framework','Carbon','tests/b056-exclusive.c','-o',target],{stdio:'inherit'});
execFileSync('/usr/bin/codesign',['--force','--sign','-',target],{stdio:'inherit'});console.log(target);