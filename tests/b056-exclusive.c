// TEST COMPETITOR ONLY. Not copied into VardoAI.app.
// Exclusive Carbon holder models a competing application that suppresses
// non-exclusive callbacks. Never use as the product shortcut backend.
#include <node_api.h>
#include <Carbon/Carbon.h>
#include <stdbool.h>
#include <stdlib.h>
#include <math.h>

typedef struct { EventHotKeyRef key; napi_threadsafe_function callback; } Slot;
static Slot slots[4];
static EventHandlerRef handler;
static UInt32 modifiers[4]={cmdKey|shiftKey,cmdKey|optionKey,cmdKey|shiftKey|optionKey,controlKey|shiftKey|optionKey};
static const OSType signature='VQ56';
static napi_value boolean(napi_env env,bool value){napi_value out;napi_get_boolean(env,value,&out);return out;}
static bool read_id(napi_env env,napi_callback_info info,size_t count,napi_value *argv,int *id){
 size_t argc=count+1;napi_value values[3];
 if(napi_get_cb_info(env,info,&argc,values,NULL,NULL)!=napi_ok||argc!=count){napi_throw_type_error(env,NULL,"INVALID_SHORTCUT_ARGUMENTS");return false;}
 napi_valuetype type;double number;
 if(napi_typeof(env,values[0],&type)!=napi_ok||type!=napi_number||napi_get_value_double(env,values[0],&number)!=napi_ok||!isfinite(number)||number<0||number>3||number!=(int)number){napi_throw_type_error(env,NULL,"INVALID_SHORTCUT_ID");return false;}
 *id=(int)number;for(size_t i=0;i<count;i++)argv[i]=values[i];return true;
}
static void call_js(napi_env env,napi_value callback,void *context,void *data){
 (void)context;(void)data;if(!env||!callback)return;napi_value undefined;napi_get_undefined(env,&undefined);napi_call_function(env,undefined,callback,0,NULL,NULL);
}
static OSStatus hotkey(EventHandlerCallRef next,EventRef event,void *data){
 (void)next;(void)data;EventHotKeyID id;
 OSStatus status=GetEventParameter(event,kEventParamDirectObject,typeEventHotKeyID,NULL,sizeof(id),NULL,&id);
 if(status!=noErr||id.signature!=signature||id.id>=4)return eventNotHandledErr;
 Slot *slot=&slots[id.id];if(slot->key&&slot->callback)napi_call_threadsafe_function(slot->callback,NULL,napi_tsfn_nonblocking);return noErr;
}
static void cleanup(void *arg){
 (void)arg;for(int i=0;i<4;i++){if(slots[i].key){UnregisterEventHotKey(slots[i].key);slots[i].key=NULL;}if(slots[i].callback){napi_release_threadsafe_function(slots[i].callback,napi_tsfn_abort);slots[i].callback=NULL;}}
 if(handler){RemoveEventHandler(handler);handler=NULL;}
}
static napi_value register_key(napi_env env,napi_callback_info info){
 int id;napi_value argv[2];if(!read_id(env,info,2,argv,&id))return NULL;
 napi_valuetype type;if(napi_typeof(env,argv[1],&type)!=napi_ok||type!=napi_function){napi_throw_type_error(env,NULL,"CALLBACK_REQUIRED");return NULL;}
 if(slots[id].key)return boolean(env,false);
 if(!handler){EventTypeSpec event={kEventClassKeyboard,kEventHotKeyPressed};if(InstallApplicationEventHandler(hotkey,1,&event,NULL,&handler)!=noErr){napi_throw_error(env,NULL,"HOTKEY_HANDLER_FAILED");return NULL;}}
 // Refuses another exclusive owner; may suppress shared owners. Test only.
 EventHotKeyID keyID={signature,(UInt32)id};EventHotKeyRef key=NULL;
 OSStatus status=RegisterEventHotKey(49,modifiers[id],keyID,GetApplicationEventTarget(),kEventHotKeyExclusive,&key);
 if(status!=noErr)return boolean(env,false);
 napi_value name;napi_create_string_utf8(env,"VardoAI Quick Access",NAPI_AUTO_LENGTH,&name);napi_threadsafe_function callback;
 if(napi_create_threadsafe_function(env,argv[1],NULL,name,1,1,NULL,NULL,NULL,call_js,&callback)!=napi_ok){UnregisterEventHotKey(key);napi_throw_error(env,NULL,"HOTKEY_CALLBACK_FAILED");return NULL;}
 napi_unref_threadsafe_function(env,callback);slots[id]=(Slot){key,callback};return boolean(env,true);
}
static napi_value unregister_key(napi_env env,napi_callback_info info){
 int id;napi_value argv[1];if(!read_id(env,info,1,argv,&id))return NULL;
 Slot *slot=&slots[id];if(slot->key){if(UnregisterEventHotKey(slot->key)!=noErr){napi_throw_error(env,NULL,"HOTKEY_RELEASE_FAILED");return NULL;}slot->key=NULL;}
 if(slot->callback){napi_release_threadsafe_function(slot->callback,napi_tsfn_abort);slot->callback=NULL;}
 return boolean(env,true);
}
static napi_value is_registered(napi_env env,napi_callback_info info){int id;napi_value argv[1];if(!read_id(env,info,1,argv,&id))return NULL;return boolean(env,slots[id].key!=NULL);}
NAPI_MODULE_INIT(){
 napi_property_descriptor methods[]={{"register",NULL,register_key,NULL,NULL,NULL,napi_default,NULL},{"unregister",NULL,unregister_key,NULL,NULL,NULL,napi_default,NULL},{"isRegistered",NULL,is_registered,NULL,NULL,NULL,napi_default,NULL}};
 napi_define_properties(env,exports,3,methods);napi_add_env_cleanup_hook(env,cleanup,NULL);return exports;
}