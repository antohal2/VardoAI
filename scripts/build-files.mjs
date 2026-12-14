import fs from 'node:fs/promises';import path from 'node:path';import {execFileSync} from 'node:child_process';
if(process.platform!=='darwin')throw Error('Files native helper requires macOS; no unsafe fallback');
const target=path.resolve(process.argv[2]??'core/files-helper');await fs.mkdir(path.dirname(target),{recursive:true});
execFileSync('/usr/bin/clang',['-x','objective-c','-O2','-fobjc-arc','-Wall','-Wextra','-framework','Foundation','native/files-helper.m','-o',target],{stdio:'inherit'});
const documents=path.join(path.dirname(target),'documents-helper');
execFileSync('/usr/bin/clang',['-x','objective-c','-O2','-fobjc-arc','-Wall','-Wextra','-framework','Foundation','-framework','PDFKit','-lz','native/documents-helper.m','-o',documents],{stdio:'inherit'});
console.log(target+'\n'+documents);
