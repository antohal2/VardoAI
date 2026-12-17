import {relative} from 'node:path';

// Discard stdout, stderr, stack traces and payloads from fixture processes.
export default async function* report(source) {
  for await (const {type,data} of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    yield JSON.stringify({file:relative(process.cwd(),data.file), name:data.name, nesting:data.nesting,
      failed:type==='test:fail', skip:data.skip, todo:data.todo,
      code:data.details?.error?.cause?.code??data.details?.error?.code})+'\n';
  }
}
