const fs=require('node:fs');
const path=require('node:path');
function rootIdentity(folder){
 if(typeof folder!=='string'||!path.isAbsolute(folder)||path.normalize(folder)!==folder||folder.includes('\0'))throw Error('Invalid root');
 let current=path.parse(folder).root;
 for(const part of folder.slice(current.length).split(path.sep).filter(Boolean)){current=path.join(current,part);const st=fs.lstatSync(current);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Root symlink denied')}
 const st=fs.lstatSync(folder);return {dev:String(st.dev),ino:String(st.ino)};
}
function verifyRoot(root){const identity=rootIdentity(root.folder);if(identity.dev!==root.dev||identity.ino!==root.ino)throw Error('Root identity changed');}
function sourcePath(root,file){
 if(typeof file!=='string'||!file||file.length>1024||path.isAbsolute(file)||file.includes('\\')||file.includes('\0')||file.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Invalid relative source');
 if(!['.txt','.md','.markdown','.csv','.json','.log','.yaml','.yml','.pdf','.docx','.xlsx'].includes(path.extname(file).toLowerCase()))throw Error('Unsupported source');
 verifyRoot(root);let current=root.folder;const parts=file.split('/');for(let i=0;i<parts.length;i++){current=path.join(current,parts[i]);const st=fs.lstatSync(current);if(st.isSymbolicLink()||(i===parts.length-1?(!st.isFile()||st.nlink!==1):!st.isDirectory()))throw Error('Linked or invalid source denied')}
 return current;
}
module.exports={rootIdentity,verifyRoot,sourcePath};
