// macOS-only, descriptor-relative filesystem boundary. No shell, no ambient paths.
// This helper is NOT a sandbox. Other same-user processes can still mutate files.
#import <Foundation/Foundation.h>
#include <CommonCrypto/CommonDigest.h>
#include <sys/stat.h>
#include <sys/stdio.h>
#include <fcntl.h>
#include <unistd.h>
#include <dirent.h>
#include <errno.h>
#define MAX_BYTES (1024*1024)
static BOOL mutation=NO;
static void output(NSDictionary *value){NSData *d=[NSJSONSerialization dataWithJSONObject:value options:0 error:NULL];write(1,d.bytes,d.length);write(1,"\n",1);}
static void die(NSString *code,NSString *message){output(@{@"ok":@NO,@"code":mutation?@"WRITE_UNKNOWN":code,@"message":message});exit(0);}
static void io(NSString *message){int e=errno;die(e==EACCES||e==EPERM?@"FILE_ACCESS_DENIED":e==EEXIST?@"DESTINATION_EXISTS":e==EXDEV?@"UNSUPPORTED_CROSS_DEVICE":e==ELOOP||e==ENOTDIR?@"SCOPE_DENIED":@"FILE_IO",message);}
static BOOL identity(struct stat a,struct stat b){return a.st_dev==b.st_dev&&a.st_ino==b.st_ino;}
static NSString *digest(NSData *data){unsigned char sum[CC_SHA256_DIGEST_LENGTH];CC_SHA256(data.bytes,(CC_LONG)data.length,sum);NSMutableString *s=[NSMutableString string];for(int i=0;i<CC_SHA256_DIGEST_LENGTH;i++)[s appendFormat:@"%02x",sum[i]];return s;}
static int directory(NSString *absolute){if(![absolute hasPrefix:@"/"])die(@"SCOPE_DENIED",@"Absolute root required");int fd=open("/",O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);for(NSString *p in [absolute componentsSeparatedByString:@"/"]){if(!p.length)continue;if([p isEqual:@"."]||[p isEqual:@".."])die(@"SCOPE_DENIED",@"Relative root components denied");int next=openat(fd,p.fileSystemRepresentation,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(next<0&&(errno==EACCES||errno==EPERM))io(@"Directory access denied");if(next<0)die(@"SCOPE_DENIED",@"Root component symlink or unavailable");close(fd);fd=next;}return fd;}
static int rootFD(NSDictionary *root){int fd=directory(root[@"folder"]);struct stat st;if(fstat(fd,&st))io(@"Root stat failed");if(![[NSString stringWithFormat:@"%llu",(unsigned long long)st.st_dev] isEqual:root[@"dev"]]||![[NSString stringWithFormat:@"%llu",(unsigned long long)st.st_ino] isEqual:root[@"ino"]])die(@"SCOPE_DENIED",@"Root identity changed");return fd;}
static int parentFD(int root,NSString *relative){NSArray *parts=[relative componentsSeparatedByString:@"/"];int fd=dup(root);for(NSUInteger i=0;i+1<parts.count;i++){NSString *part=parts[i];if(!part.length||[part isEqual:@"."]||[part isEqual:@".."])die(@"SCOPE_DENIED",@"Invalid path");int next=openat(fd,part.fileSystemRepresentation,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(next<0&&(errno==EACCES||errno==EPERM))io(@"Directory access denied");if(next<0)die(@"SCOPE_DENIED",@"Parent symlink or unavailable");close(fd);fd=next;}return fd;}
static int sourceFD(int parent,NSString *name,struct stat *st){int fd=openat(parent,name.fileSystemRepresentation,O_RDONLY|O_NONBLOCK|O_NOFOLLOW|O_CLOEXEC);if(fd<0)io(@"Source open failed");if(fstat(fd,st))io(@"Source stat failed");if(!S_ISREG(st->st_mode)||st->st_nlink!=1)die(@"SCOPE_DENIED",@"Regular non-linked file required");if(st->st_size>MAX_BYTES)die(@"FILE_TOO_LARGE",@"Source exceeds 1 MiB");return fd;}
static NSData *bytes(int fd){NSMutableData *d=[NSMutableData data];char buffer[8192];ssize_t n;if(lseek(fd,0,SEEK_SET)<0)io(@"Seek failed");while((n=read(fd,buffer,sizeof(buffer)))>0){[d appendBytes:buffer length:n];if(d.length>MAX_BYTES)die(@"FILE_TOO_LARGE",@"Source exceeds 1 MiB");}if(n<0)io(@"Read failed");return d;}
static NSString *text(NSData *data){NSString *s=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];if(!s||[s rangeOfString:[NSString stringWithFormat:@"%C",(unichar)0]].location!=NSNotFound)die(@"UNSUPPORTED_FILE",@"Only valid UTF-8 non-binary text supported");return s;}
static void stillNamed(int parent,NSString *name,struct stat expected){struct stat now;if(fstatat(parent,name.fileSystemRepresentation,&now,AT_SYMLINK_NOFOLLOW)||!S_ISREG(now.st_mode)||now.st_nlink!=1||!identity(now,expected))die(@"SCOPE_DENIED",@"File identity changed");}
static void revision(NSData *data,id expected){NSString *current=digest(data);if(![current isEqual:expected]){output(@{@"ok":@NO,@"code":@"REVISION_CONFLICT",@"message":@"Expected content revision differs; reread and obtain a new decision",@"currentRevision":current});exit(0);}}
int main(void){@autoreleasepool{
 NSMutableData *input=[NSMutableData data];char b[8192];ssize_t n;while((n=read(0,b,sizeof(b)))>0){[input appendBytes:b length:n];if(input.length>3*MAX_BYTES)die(@"INVALID_INPUT",@"Request too large");}
 NSDictionary *q=[NSJSONSerialization JSONObjectWithData:input options:0 error:NULL];if(![q isKindOfClass:NSDictionary.class])die(@"INVALID_INPUT",@"JSON object required");
 int root=rootFD(q[@"root"]);NSString *op=q[@"operation"],*relative=q[@"path"]?:@"";
 if([op isEqual:@"list"]){int fd=relative.length?parentFD(root,[relative stringByAppendingString:@"/unused"]):dup(root);DIR *dir=fdopendir(fd);if(!dir)io(@"Directory unavailable");NSMutableArray *entries=[NSMutableArray array];BOOL truncated=NO;struct dirent *entry;while(1){errno=0;entry=readdir(dir);if(!entry){if(errno)io(@"Directory read failed");break;}if(!strcmp(entry->d_name,".")||!strcmp(entry->d_name,".."))continue;if(entries.count>=512){truncated=YES;break;}NSString *name=[[NSFileManager defaultManager]stringWithFileSystemRepresentation:entry->d_name length:strlen(entry->d_name)];struct stat st;if(fstatat(fd,entry->d_name,&st,AT_SYMLINK_NOFOLLOW))io(@"Directory changed while listing");[entries addObject:@{@"name":name,@"type":S_ISLNK(st.st_mode)?@"symlink":S_ISDIR(st.st_mode)?@"directory":S_ISREG(st.st_mode)?@"file":@"other"}];}closedir(dir);output(@{@"ok":@YES,@"items":entries,@"truncated":@(truncated)});return 0;}
 int parent=parentFD(root,relative);NSString *name=relative.lastPathComponent;
 if([op isEqual:@"write_text"]&&q[@"expectedRevision"]==NSNull.null){
  NSData *data=[q[@"text"] dataUsingEncoding:NSUTF8StringEncoding];if(!data||data.length>MAX_BYTES)die(@"INVALID_INPUT",@"Invalid text");text(data);
  NSString *temp=[@".vardo-stage-" stringByAppendingString:NSUUID.UUID.UUIDString];int fd=openat(parent,temp.fileSystemRepresentation,O_RDWR|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0600);if(fd<0)io(@"Staging file creation failed");
  const char *p=data.bytes;size_t left=data.length;while(left){ssize_t count=write(fd,p,left);if(count<=0){unlinkat(parent,temp.fileSystemRepresentation,0);io(@"Staging write failed");}p+=count;left-=count;}
  if(fsync(fd)||![bytes(fd) isEqual:data]){unlinkat(parent,temp.fileSystemRepresentation,0);die(@"FILE_IO",@"Staging verification failed; destination unchanged");}
  // Atomic no-replace publication; NEVER fall back to ordinary rename.
  if(renameatx_np(parent,temp.fileSystemRepresentation,parent,name.fileSystemRepresentation,RENAME_EXCL)){int e=errno;unlinkat(parent,temp.fileSystemRepresentation,0);errno=e;io(@"No-clobber publication refused");}
  mutation=YES;struct stat st;if(fstat(fd,&st))io(@"Published stat failed");stillNamed(parent,name,st);NSData *saved=bytes(fd);if(![saved isEqual:data]||fsync(parent))die(@"WRITE_UNKNOWN",@"Published destination readback/durability not confirmed; inspect before retry");
  close(fd);output(@{@"ok":@YES,@"fileIdentity":[NSString stringWithFormat:@"%llu:%llu",(unsigned long long)st.st_dev,(unsigned long long)st.st_ino],@"sha256":digest(saved),@"revision":digest(saved),@"completeness":@"complete"});return 0;
 }
 struct stat before;int fd=sourceFD(parent,name,&before);NSData *data=bytes(fd);stillNamed(parent,name,before);NSString *hash=digest(data);
 if([op isEqual:@"read_document"]){struct stat after;if(fstat(fd,&after)||before.st_size!=after.st_size||before.st_mtimespec.tv_sec!=after.st_mtimespec.tv_sec||before.st_mtimespec.tv_nsec!=after.st_mtimespec.tv_nsec||before.st_ctimespec.tv_sec!=after.st_ctimespec.tv_sec||before.st_ctimespec.tv_nsec!=after.st_ctimespec.tv_nsec||data.length!=(NSUInteger)after.st_size)die(@"STALE_SOURCE",@"Source changed during snapshot");if(q[@"expectedRevision"]!=NSNull.null)revision(data,q[@"expectedRevision"]);NSString *binding=[NSString stringWithFormat:@"%llu:%llu:%lld:%ld:%ld:%ld:%ld",(unsigned long long)after.st_dev,(unsigned long long)after.st_ino,(long long)after.st_size,after.st_mtimespec.tv_sec,after.st_mtimespec.tv_nsec,after.st_ctimespec.tv_sec,after.st_ctimespec.tv_nsec];output(@{@"ok":@YES,@"base64":[data base64EncodedStringWithOptions:0],@"identity":binding,@"sha256":hash,@"revision":hash,@"completeness":@"complete"});return 0;}
 if([op isEqual:@"read_text"]){NSString *s=text(data);output(@{@"ok":@YES,@"text":s,@"sha256":hash,@"revision":hash,@"encoding":@"UTF-8",@"completeness":@"complete"});return 0;}
 revision(data,q[@"expectedRevision"]);
 if([op isEqual:@"write_text"])die(@"UNSUPPORTED_ATOMIC_REPLACE",@"Conditional hash-and-replace is not an atomic filesystem primitive. Existing file, mode, ACL and xattrs left untouched; no unsafe check-then-rename fallback.");
 if([op isEqual:@"move"]){
  int destRoot=rootFD(q[@"destinationRoot"]),destParent=parentFD(destRoot,q[@"destination"]);NSString *destName=[q[@"destination"] lastPathComponent];struct stat dst;if(fstat(destParent,&dst))io(@"Destination stat failed");if(dst.st_dev!=before.st_dev)die(@"UNSUPPORTED_CROSS_DEVICE",@"Cross-device move unsupported; no copy/remove attempted");
  // Protect cooperating Core calls via synchronous broker; RENAME_EXCL is the
  // no-overwrite primitive. Same-user source mutation is not OS-isolated.
  stillNamed(parent,name,before);revision(bytes(fd),q[@"expectedRevision"]);
  if(renameatx_np(parent,name.fileSystemRepresentation,destParent,destName.fileSystemRepresentation,RENAME_EXCL))io(@"No-clobber move refused");mutation=YES;
  stillNamed(destParent,destName,before);struct stat old;if(fstatat(parent,name.fileSystemRepresentation,&old,AT_SYMLINK_NOFOLLOW)==0||errno!=ENOENT)die(@"WRITE_UNKNOWN",@"Source absence not confirmed after move");NSData *saved=bytes(fd);if(![digest(saved) isEqual:hash]||fsync(destParent)||fsync(parent))die(@"WRITE_UNKNOWN",@"Moved destination readback/durability not confirmed; inspect both paths before retry");
  output(@{@"ok":@YES,@"sha256":hash,@"revision":hash,@"sourceAbsent":@YES,@"completeness":@"complete"});return 0;
 }
 die(@"INVALID_INPUT",@"Unsupported operation");
}return 0;}
