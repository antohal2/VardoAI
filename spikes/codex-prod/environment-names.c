// Environment NAMES only; no values or credential item lookups.
#include <Security/SecKeychain.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
#include <string.h>
extern char **environ;
static void names(const char *phase){for(char **p=environ;*p;p++){const char *eq=strchr(*p,'=');if(eq)printf("%s:%.*s\n",phase,(int)(eq-*p),*p);}}
int main(void){names("before");SecKeychainRef ref=NULL;OSStatus s=SecKeychainCopyDefault(&ref);printf("status:%d\n",(int)s);if(ref)CFRelease(ref);names("after");return 0;}
