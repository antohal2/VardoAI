import {mkdtempSync,rmdirSync,accessSync,constants,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {homedir,tmpdir} from 'node:os';
import {resolve} from 'node:path';
const errors=[];
function check(name,fn){try{fn()}catch{errors.push(name)}}
for(const helper of ['files','documents'])check(helper+'-helper: npm run build:files',()=>accessSync('core/'+helper+'-helper',constants.X_OK));
check('Установите зависимости через npm ci',()=>execFileSync('npm',['ls','--depth=0'],{stdio:'ignore'}));
check('Укажите TMPDIR=/private/tmp',()=>{if(realpathSync(tmpdir())!==resolve(tmpdir()))throw Error();accessSync(tmpdir(),constants.W_OK)});
check('Для миграции нужна история Git',()=>execFileSync('git',['cat-file','-e','1ebb7bebf823be6feb406c1cec4523d39786dd50^{commit}'],{stdio:'ignore'}));
check('Нужен доступный каталог $HOME/.hermes/cache/scratch для тестовых данных',()=>{
 const probe=mkdtempSync(resolve(homedir(),'.hermes/cache/scratch/vardo-qa-'));
 rmdirSync(probe);
});
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}
