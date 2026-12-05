// Read-only default-Keychain reference probe; NEVER reads any item/value.
#include <Security/SecKeychain.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
int main(void) {
 SecKeychainRef keychain = NULL;
 OSStatus status = SecKeychainCopyDefault(&keychain);
 printf("{\"operation\":\"SecKeychainCopyDefault\",\"status\":%d,\"returned_reference\":%s,\"item_value_reads\":0}\n", (int)status, keychain ? "true" : "false");
 if (keychain) CFRelease(keychain);
 return 0;
}
