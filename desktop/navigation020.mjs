export const routes={
 'Проект':['home','projects','files','docs','knowledge','terminal'],
 'Диалог':['chat'], 'Обзор':['tasks','runs','automation'],
 'Основные':['settings'], 'Модели':['provider'], 'Расширения':['modules','mcp','skills'],
 'Приватность':['security','privacy','secrets','memory'], 'Ещё':['improve','resources','journal']
};
export function navigation(){
 let draft={screen:'chat',key:null},current=draft;
 return {get current(){return current},open(screen,key=null){
  current={screen,key};if(screen==='chat')draft=current;
 },resume(){current=draft}};
}
