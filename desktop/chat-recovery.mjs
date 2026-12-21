import {tooLarge} from './chat-window.mjs';

// Closed vocabulary: never interpolate a provider message, code, URL or model.
const known=new Map([
 ['PLAN_LEFT_BEFORE_SEND',['dialog','План не отправлен: во время подготовки вы перешли в другой чат. Проверьте черновик в исходном диалоге и продолжите подготовку плана.','resumePlan']],
 ['STALE_DIALOG',['dialog','Диалог или модель изменились. Откройте исходный чат и проверьте текст перед отправкой.','edit']],
 ['STALE_SCOPE',['scope','Права или контекст изменились. Проверьте доступ и вложения перед отправкой.','edit']],
 ['PERSONAL_PROVIDER_ERROR',['provider','Не удалось подтвердить ответ модели. Проверьте соединение и последнюю попытку перед повтором.']],
 ['APPROVAL_DENIED',['permission','Чтение отклонено. Файл не отправлен модели.']],
 ['POLICY_DENIED',['permission','Правила проекта запрещают чтение файла.']],
 ['STALE_SOURCE_SELECTION',['source','Источник изменился. Выберите его заново в разделе «Файлы».']],
 ['STALE_SOURCE',['source','Файл изменился. Выберите его заново в разделе «Файлы».']],
 ['UNSUPPORTED_FILE',['source','Выберите текстовый файл в кодировке UTF-8.']],
 ['FILE_TOO_LARGE',['source','Выберите файл меньшего размера.']],
 ['STEP_TOOL',['tool','Не удалось получить результат расширения. Проверьте его доступ и журнал перед повтором.']],
 ['STEP_DECLINED',['permission','Действие отклонено. Запрос модели не отправлен.']],
 ['STEP_NO_MATCH',['source','Совпадений нет. Запрос модели не отправлен. Проверьте регистр и измените поиск в плане.']],
 ['STEP_MATCH_LIMIT',['source','Слишком много совпадений. Уточните поиск в плане.']],
 ['RESEARCH_TEXT',['source','Для исследования нужен непустой текст UTF-8.']],
 ['RESEARCH_SIZE',['source','Файл слишком большой. Выберите фрагмент до 12 КБ с учётом разметки.']],
 ['PROVIDER_UNREACHABLE',['offline','Нет ответа: LM Studio недоступна. Проверьте локальный сервер.','settings']],
 ['PROVIDER_HTTP_ERROR',['http','Нет ответа: сервер LM Studio вернул ошибку HTTP.']],
 ['PROVIDER_TIMEOUT',['timeout','Время ожидания ответа истекло.']],
 ['LOCAL_LM_MODEL_MISMATCH',['model','LM Studio не подтвердила выбранную модель.','settings']],
 ['PERSONAL_MODEL_UNAVAILABLE',['model','Модель недоступна.','settings']],
 ['CODEX_AUTH',['auth','Вход в Codex не подтверждён.','settings']],
 ['CODEX_UNPACKAGED',['adapter','В этой сборке нет адаптера Codex.','settings']],
 ['CODEX_START',['start','Не удалось запустить защищённый сеанс Codex.','settings']],
 ['CODEX_EXIT',['exit','Сеанс Codex прервался до получения ответа.']],
 ['CODEX_BUSY',['busy','Codex занят другим запросом.']],
 ['CODEX_INCOMPLETE',['incomplete','Codex не завершил ответ. Для этой попытки подробности не сохранились.']],
 ['CODEX_DNS',['offline','Не удалось найти сервер Codex. Проверьте подключение к сети.']],
 ['CODEX_STATE',['invalid','Сеанс Codex нарушил порядок обмена данными. Повторите запрос в новом сеансе.']],
 ['CODEX_CONTEXT_UNCONFIRMED',['context','Передача контекста в Codex не подтверждена. Ответ не принят.']],
 ['CODEX_NO_ANSWER',['incomplete','Контекст передан. Codex завершил запрос без сообщения.']],
 ['CODEX_EMPTY_ANSWER',['empty','Codex вернул пустое сообщение.']],
 ['CODEX_ABORTED',['interrupted','Codex прервал обработку запроса. Причина не указана.']],
 ['STREAM_INCOMPLETE',['incomplete','Модель не завершила ответ.']],
 ['PROTOCOL_ERROR',['invalid','Получен некорректный ответ модели.']],
 ['EMPTY_RESPONSE',['empty','Модель вернула пустой ответ.']],
 ['PLAN_CONTEXT_LIMIT',['size','В окне модели нет места для запроса, шаблона и ответа. Сократите вход или измените лимит генерации в настройках проекта.','edit']],
 ['CHAT_INPUT_TOO_LARGE',['size',tooLarge,'edit']],
 ['PERSONAL_INTERRUPTED',['interrupted','Запрос прерван до получения ответа.']],
 ['CANCELLED',['stopped','Запрос остановлен']]
]);
export const safeCode=code=>known.has(code)?code:'PERSONAL_PROVIDER_ERROR';
// Compact, bounded diagnostic stored in existing attempt and run code columns.
const incomplete=/^STREAM_INCOMPLETE:(length|content_filter|cancelled|error|missing|unknown):([0-9]{1,4}):([0-9]{1,8}|-)$/;
export function failureCodeFor(error){
 const code=safeCode(error?.code??(['STALE_DIALOG','EMPTY_RESPONSE'].includes(error?.message)?error.message:undefined));
 if(code!=='STREAM_INCOMPLETE')return code;
 const {finishReason,maxTokens,completionTokens}=error;
 if(typeof finishReason!=='string'||!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>8192)return code;
 const value=[code,finishReason,maxTokens,Number.isSafeInteger(completionTokens)?completionTokens:'-'].join(':');
 return incomplete.test(value)?value:code;
}
export function recovery(code){
 const match=typeof code==='string'&&incomplete.exec(code);
 if(match){
  const [,reason,max,count]=match;
  const message={
   length:count!=='-'&&Number(count)>=Number(max)
    ?'Достигнут лимит генерации LM Studio ('+max+' токенов). Попросите более короткий ответ.'
    :'LM Studio остановил ответ по ограничению длины. Сократите запрос или историю.',
   content_filter:'LM Studio остановил ответ из-за фильтра содержимого.',
   cancelled:'LM Studio сообщил об отмене генерации.',
   error:'LM Studio сообщил об ошибке генерации.',
   missing:'LM Studio не указал причину завершения ответа.',
   unknown:'LM Studio вернул неизвестную причину завершения ответа.'
  }[reason];
  return {category:'incomplete',message,action:'retry',finishReason:reason,maxTokens:Number(max),completionTokens:count==='-'?null:Number(count)};
 }
 const [category,message,action='retry']=known.get(code)??['unknown','Ответ не получен. Причина неизвестна.'];
 return {category,message,action};
}
