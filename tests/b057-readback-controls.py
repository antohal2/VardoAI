#!/usr/bin/env python3
"""Mutation controls for saved B057 evidence; never changes original artifacts."""
import argparse,copy,json,pathlib,runpy
p=argparse.ArgumentParser();p.add_argument('root',type=pathlib.Path);args=p.parse_args()
verify=runpy.run_path(str(pathlib.Path(__file__).with_name('b057-readback.py')))['verify']
original=json.loads((args.root/'report.json').read_text());verify(args.root,original)
results=[{'name':'исходный положительный контроль','status':'PASS'}]

def check(name,mutate,expected):
 report=copy.deepcopy(original);mutate(report)
 try:verify(args.root,report)
 except AssertionError as error:
  assert expected in str(error),(name,str(error));results.append({'name':name,'status':'REJECTED_AS_EXPECTED','reason':str(error)})
 else:raise AssertionError('Verifier accepted mutation: '+name)

def reading(report):return next(r for r in report['matrix'] if r['id']=='dark-960x640-200')['reading'][0]
check('удалён native сценарий',lambda r:r['matrix'].pop(),'Full twelve-case')
check('подменены внешние bounds',lambda r:r['matrix'][0]['geometry']['native']['outer'].update(width=961),'Wrong actual native')
check('новый Run от просмотра',lambda r:r['finalCounters'].update(runs=99),'Navigation created effects')
check('потерян черновик',lambda r:r['matrix'][0]['afterState'].update(draft={'prompt':'changed'}),'Draft/context lost')
check('переход к чужому Run',lambda r:r['matrix'][0]['openedRun'].update(runId='different'),'Wrong destination Run')
check('фокус перекрыт',lambda r:r['matrix'][0]['returnFocus']['points'][0].update(hit=False),'Invisible keyboard focus')
check('нет реальных refresh',lambda r:reading(r)['after'].update(draws=reading(r)['before']['draws']),'Not two real background')
check('отсоединённый DOM/нулевая высота',lambda r:reading(r)['before'].update(connected=False,height=0,total=0),'Detached/empty')
check('прокрутка сброшена',lambda r:reading(r)['after'].update(top=0),'Reading position/text/focus lost')
check('новый запрос унаследовал позицию',lambda r:r['identityTransitions']['newReading'].update(top=100),'Replacement inherited')
check('отозванный текст вернулся',lambda r:r['identityTransitions']['afterReturn'].update(preCount=1),'Revoked parameters returned')
check('подменён PNG SHA',lambda r:r['screenshots'][0].update(sha256='0'*64),'PNG digest/dimensions mismatch')
print(json.dumps({'schema':'b057-verifier-controls-v1','status':'PASS','scope':'Контроли offline-верификатора; не дополнительные GUI/AI-прогоны','positive':1,'negative':len(results)-1,'checks':results},ensure_ascii=False,indent=2))
