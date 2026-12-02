// Investigation only. Never linked into the Files helper.
#import <Foundation/Foundation.h>
#include <sys/mount.h>
#include <fcntl.h>
#include <errno.h>
#include <unistd.h>
static void emit(id object) {
 NSData *d=[NSJSONSerialization dataWithJSONObject:object options:0 error:NULL];
 fwrite(d.bytes,1,d.length,stdout);puts("");fflush(stdout);
}
int main(int argc,char **argv){@autoreleasepool{
 if(argc!=3)return 2;
 NSString *mode=@(argv[1]),*path=@(argv[2]);
 if([mode isEqual:@"lease"]){
  NSMutableArray *results=[NSMutableArray array];
  for(NSNumber *dir in @[@NO,@YES]){
   NSString *p=dir.boolValue?path.stringByDeletingLastPathComponent:path;
   int fd=open(p.fileSystemRepresentation,O_RDONLY|O_NOFOLLOW|O_CLOEXEC);
   if(fd<0)return 3;
   for(NSNumber *type in @[@(F_RDLCK),@(F_WRLCK)]){
    errno=0;int rc=fcntl(fd,F_SETLEASE,F_SETLEASE_ARG(type.intValue,1));int e=errno;
    errno=0;int got=fcntl(fd,F_GETLEASE);int ge=errno;
    [results addObject:@{@"directory":dir,@"type":type,@"rc":@(rc),@"errno":@(e),@"get":@(got),@"getErrno":@(ge)}];
    if(rc!=-1)fcntl(fd,F_SETLEASE,F_UNLCK);
   }
   close(fd);
  }
  struct statfs st;if(statfs(path.fileSystemRepresentation,&st))return 4;
  emit(@{@"filesystem":@(st.f_fstypename),@"results":results});return 0;
 }
 if([mode isEqual:@"coordinate"]){
  NSFileCoordinator *c=[[NSFileCoordinator alloc]initWithFilePresenter:nil];NSError *err=nil;
  [c coordinateWritingItemAtURL:[NSURL fileURLWithPath:path] options:NSFileCoordinatorWritingForReplacing error:&err byAccessor:^(NSURL *url){
   emit(@{@"event":@"ENTER"});
   // Parent bounds this wait and kills us on timeout. No production wait.
   getchar();
   NSString *value=[NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:NULL];
   emit(@{@"event":@"EXIT",@"observed":value?:@"UNREADABLE"});
  }];
  if(err){emit(@{@"error":err.description});return 5;}return 0;
 }
 return 2;
}}
