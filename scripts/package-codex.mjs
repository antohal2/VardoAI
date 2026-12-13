import fs from 'node:fs/promises';import path from 'node:path';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {gunzipSync} from 'node:zlib';
// Build-time input only. Fixed approved production host; no executable path from runtime settings.
const pinned='78cbf3f1198c302e0d1b7ac88884c518b6fb2e35cb470724d7bce838e56ababd';
export async function stageCodex(stage,receipt){const dir=path.join(stage,'vardo-codex'),spike='spikes/codex-prod';const b=JSON.parse(await fs.readFile(receipt));if(b.compiled_kind!=='subscription'||b.executable_sha256!==pinned||b.loopback_literal_present!==false||b.closed_proxy_literal_present!==true)throw Error('Unexpected subscription host');const payload=gunzipSync(await fs.readFile(b.compressed_executable),{maxOutputLength:256*1024*1024});if(createHash('sha256').update(payload).digest('hex')!==pinned)throw Error('Codex binary digest');await fs.mkdir(dir);await fs.writeFile(path.join(dir,'vardo-codex-subscription'),payload,{flag:'wx',mode:0o755});execFileSync('codesign',['--verify','--strict',path.join(dir,'vardo-codex-subscription')]);execFileSync('/usr/bin/clang',[path.join(spike,'peer-check.c'),'-lproc','-o',path.join(dir,'peer-check')]);execFileSync('codesign',['--force','--sign','-',path.join(dir,'peer-check')]);await stageLogin(dir);return dir;}

export async function stageLogin(dir){
 const archive=process.env.VARDO_CODEX_CLI_ARCHIVE;
 const bytes=archive?await fs.readFile(archive):Buffer.from(await (await fetch('https://registry.npmjs.org/@openai/codex/-/codex-0.173.0-darwin-arm64.tgz',{redirect:'error'})).arrayBuffer());
 if(createHash('sha512').update(bytes).digest('hex')!=='f578aaae6d5b5433814147c9b9d293550643559782b620d4b92848d1da27c8719f7e2e9a18c659b1ffc59d292f2f283ab0be52a150815e943874aade9844873f')throw Error('Codex distribution mismatch');
 const cli=execFileSync('/usr/bin/tar',['-xOf','-','package/vendor/aarch64-apple-darwin/bin/codex'],{input:bytes,maxBuffer:512*1024*1024});
 if(createHash('sha256').update(cli).digest('hex')!=='c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2')throw Error('Codex CLI mismatch');
 await fs.writeFile(path.join(dir,'codex-cli.gz'),(await import('node:zlib')).gzipSync(cli,{level:1}),{flag:'wx'});
 const work=await fs.mkdtemp(path.join((await import('node:os')).tmpdir(),'vardo-auth-'));
 try{
  execFileSync('uvx',['--python','3.12','--from','pyinstaller==6.16.0','pyinstaller','--onefile','--clean','--specpath',work,'--workpath',work,'--distpath',dir,'scripts/vardo-codex.py'],{stdio:'inherit'});
  await fs.copyFile('scripts/Codex-login.command',path.join(dir,'Codex-login.command'));
 }finally{await fs.rm(work,{recursive:true,force:true})}
}
