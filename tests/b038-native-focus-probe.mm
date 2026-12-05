// Diagnostic-only, process-local AppKit observation and synthetic Return.
// No CGEvent, Accessibility, event monitor, swizzle, or global interception.
#import <Cocoa/Cocoa.h>
#include <node_api.h>
static NSDictionary *windowInfo(NSWindow *w) {
 NSView *root=w.contentView;
 if(!root)return @{};
 NSMutableArray *buttons=[NSMutableArray array];
 NSMutableArray *views=[NSMutableArray arrayWithObject:root];
 while(views.count){NSView *v=views.lastObject;[views removeLastObject];[views addObjectsFromArray:v.subviews];if([v isKindOfClass:NSButton.class]){NSButton *b=(NSButton*)v;[buttons addObject:@{@"title":b.title?:@"",@"keyEquivalent":b.keyEquivalent?:@"",@"tag":@(b.tag),@"enabled":@(b.enabled),@"firstResponder":@(w.firstResponder==b),@"defaultButtonCell":@(w.defaultButtonCell==b.cell),@"highlighted":@(b.highlighted)}];}}
 return @{@"number":@(w.windowNumber),@"frame":NSStringFromRect(w.frame),@"title":w.title?:@"",@"class":NSStringFromClass(w.class),@"key":@(w.isKeyWindow),@"main":@(w.isMainWindow),@"visible":@(w.visible),@"level":@(w.level),@"sheetParent":@(w.sheetParent.windowNumber),@"attachedSheet":@(w.attachedSheet.windowNumber),@"firstResponderClass":w.firstResponder?NSStringFromClass(w.firstResponder.class):@"",@"buttons":buttons};
}
static napi_value snapshot(napi_env env,napi_callback_info info){@autoreleasepool{
 NSMutableArray *windows=[NSMutableArray array];for(NSWindow *w in NSApp.windows)[windows addObject:windowInfo(w)];
 NSDictionary *d=@{@"mainThread":@(NSThread.isMainThread),@"appActive":@(NSApp.active),@"keyWindow":windowInfo(NSApp.keyWindow),@"mainWindow":windowInfo(NSApp.mainWindow),@"windows":windows};
 NSData *data=[NSJSONSerialization dataWithJSONObject:d options:0 error:nil];napi_value out;napi_create_string_utf8(env,(const char*)data.bytes,data.length,&out);return out;
}}
static napi_value sendKey(napi_env env,napi_callback_info info){@autoreleasepool{
 size_t argc=1;napi_value argv[1];napi_get_cb_info(env,info,&argc,argv,NULL,NULL);int32_t code=36;if(argc)napi_get_value_int32(env,argv[0],&code);NSString *chars=code==53?@"\x1b":@"\r";
 NSWindow *w=NSApp.keyWindow;
 // Deliberately target only this process's existing key window, not a chosen sheet.
 for(NSNumber *type in @[@(NSEventTypeKeyDown),@(NSEventTypeKeyUp)]){
 NSEvent *e=[NSEvent keyEventWithType:(NSEventType)type.integerValue location:NSZeroPoint modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:w.windowNumber context:nil characters:chars charactersIgnoringModifiers:chars isARepeat:NO keyCode:code];[NSApp sendEvent:e];
 }
 napi_value out;napi_get_boolean(env,w!=nil,&out);return out;
}}
NAPI_MODULE_INIT(){napi_value f;napi_create_function(env,"snapshot",NAPI_AUTO_LENGTH,snapshot,NULL,&f);napi_set_named_property(env,exports,"snapshot",f);napi_create_function(env,"sendKey",NAPI_AUTO_LENGTH,sendKey,NULL,&f);napi_set_named_property(env,exports,"sendKey",f);return exports;}
