// Bench confinement only. No Keychain/Mach lookup, production HOME, DNS,
// child process, aliases or external network permissions are granted.
export function sandboxProfile(exe,root){
 return `(version 1)\n(deny default)\n(allow process-exec (literal ${JSON.stringify(exe)}))\n(allow signal (target self))\n(allow sysctl-read)\n(allow file-read-metadata)\n(allow file-read-data (literal "/"))\n(allow file-read* (literal ${JSON.stringify(exe)}) (subpath ${JSON.stringify(root)})\n (subpath "/System/Library/Frameworks") (subpath "/System/Library/PrivateFrameworks")\n (subpath "/System/Library/dyld") (subpath "/usr/lib")\n (subpath "/System/Volumes/Preboot/Cryptexes/OS/usr/lib") (subpath "/System/Cryptexes/OS/usr/lib")\n (literal "/private/etc/codex/config.toml")\n (literal "/private/etc/codex/managed_config.toml")\n (literal "/private/etc/codex/requirements.toml"))\n(allow file-write* (subpath ${JSON.stringify(root)}))\n(allow network-outbound (remote ip "localhost:54234"))\n`;
}
