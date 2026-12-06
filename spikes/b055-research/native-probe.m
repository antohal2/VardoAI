// B055 research only: not linked to app. Parent supplies fresh synthetic roots.
#import <Foundation/Foundation.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <unistd.h>
#include <stdio.h>
#include <errno.h>

static void emit(NSDictionary *fields) {
    NSMutableDictionary *d = [fields mutableCopy];
    d[@"time"] = [[NSDate date] description];
    d[@"epochSeconds"] = @([[NSDate date] timeIntervalSince1970]);
    d[@"pid"] = @(getpid());
    NSData *data = [NSJSONSerialization dataWithJSONObject:d options:0 error:NULL];
    @synchronized([NSFileCoordinator class]) {
        fwrite(data.bytes, 1, data.length, stdout); puts(""); fflush(stdout);
    }
}
static NSString *text(NSURL *url) {
    return [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:NULL] ?: @"<unreadable>";
}
static NSDictionary *version(NSFileVersion *v) {
    if (!v) return @{@"available":@NO};
    return @{@"available":@YES, @"id":[(id)v.persistentIdentifier description] ?: @"nil",
             @"name":v.localizedName ?: @"nil", @"date":v.modificationDate.description ?: @"nil",
             @"conflict":@(v.conflict), @"local":@(v.hasLocalContents), @"text":text(v.URL)};
}
static void snapshot(NSURL *url) {
    NSMutableDictionary *d = [@{@"event":@"SNAPSHOT", @"path":url.path, @"text":text(url)} mutableCopy];
    for (NSURLResourceKey key in @[NSURLGenerationIdentifierKey, NSURLDocumentIdentifierKey,
                                   NSURLFileResourceIdentifierKey, NSURLFileIdentifierKey,
                                   NSURLFileContentIdentifierKey]) {
        id value = nil; NSError *error = nil;
        BOOL ok = [url getResourceValue:&value forKey:key error:&error];
        d[key] = @{@"ok":@(ok), @"value":[value description] ?: @"nil", @"error":error.description ?: @"none"};
    }
    struct stat s;
    if (stat(url.fileSystemRepresentation, &s) == 0) {
        d[@"ino"] = @(s.st_ino); d[@"dev"] = @(s.st_dev); d[@"mode"] = @(s.st_mode & 07777);
        d[@"birthtime"] = @[@(s.st_birthtimespec.tv_sec), @(s.st_birthtimespec.tv_nsec)];
    }
    struct statfs fs;
    if (statfs(url.fileSystemRepresentation, &fs) == 0) d[@"fs"] = @(fs.f_fstypename);
    d[@"current"] = version([NSFileVersion currentVersionOfItemAtURL:url]);
    NSMutableArray *others = [NSMutableArray array];
    for (NSFileVersion *v in [NSFileVersion otherVersionsOfItemAtURL:url]) [others addObject:version(v)];
    d[@"others"] = others;
    d[@"unresolvedCount"] = @([NSFileVersion unresolvedConflictVersionsOfItemAtURL:url].count);
    emit(d);
}

@interface ProbePresenter : NSObject <NSFilePresenter>
@property(copy) NSURL *presentedItemURL;
@property NSOperationQueue *presentedItemOperationQueue;
@property NSData *dirty;
@end
@implementation ProbePresenter
- (void)relinquishPresentedItemToWriter:(void (^)(void (^)(void)))writer {
    emit(@{@"event":@"PRESENTER_RELINQUISH"});
    writer(^{ emit(@{@"event":@"PRESENTER_REACQUIRE"}); });
}
- (void)savePresentedItemChangesWithCompletionHandler:(void (^)(NSError *))completion {
    emit(@{@"event":@"PRESENTER_SAVE_REQUEST", @"dirty":@(self.dirty != nil)});
    __block NSError *writeError = nil;
    if (self.dirty) {
        NSError *coordError = nil;
        NSFileCoordinator *c = [[NSFileCoordinator alloc] initWithFilePresenter:self];
        [c coordinateWritingItemAtURL:self.presentedItemURL options:0 error:&coordError byAccessor:^(NSURL *u) {
            if ([self.dirty writeToURL:u options:NSDataWritingAtomic error:&writeError]) self.dirty = nil;
        }];
        if (coordError) writeError = coordError;
    }
    emit(@{@"event":@"PRESENTER_SAVED", @"text":text(self.presentedItemURL), @"error":writeError.description ?: @"none"});
    completion(writeError);
}
- (void)presentedItemDidChange { emit(@{@"event":@"PRESENTER_CHANGED"}); }
@end

int main(int argc, char **argv) { @autoreleasepool {
    if (argc < 3) return 2;
    NSString *mode = @(argv[1]);
    NSURL *url = [NSURL fileURLWithPath:@(argv[2])];
    // Deliberately narrow accidental-misuse guard, not a hostile-user sandbox.
    NSString *root = url.path.stringByDeletingLastPathComponent;
    if (![[NSFileManager defaultManager] fileExistsAtPath:[root stringByAppendingPathComponent:@".b055-synthetic"]]) return 3;
    if ([mode isEqual:@"coordinate"] || [mode isEqual:@"presenter"] || [mode isEqual:@"replace"]) {
        int lastPathArg = [mode isEqual:@"coordinate"] ? 4 : 3;
        if (argc <= lastPathArg) return 2;
        for (int i = 3; i <= lastPathArg; i++) {
            if (![@(argv[i]).stringByDeletingLastPathComponent isEqual:root]) return 3;
        }
    }
    if ([mode isEqual:@"snapshot"]) { snapshot(url); return 0; }
    if ([mode isEqual:@"coordinate"] && argc == 6) {
        NSData *expected = [NSData dataWithContentsOfFile:@(argv[3])];
        NSData *proposed = [NSData dataWithContentsOfFile:@(argv[4])];
        if (!expected || !proposed) return 4;
        NSFileCoordinatorWritingOptions opts = [@(argv[5]) isEqual:@"merge"] ? NSFileCoordinatorWritingForMerging : NSFileCoordinatorWritingForReplacing;
        NSError *err = nil;
        emit(@{@"event":@"REQUEST"});
        NSFileCoordinator *c = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
        [c coordinateWritingItemAtURL:url options:opts error:&err byAccessor:^(NSURL *u) {
            BOOL match = [[NSData dataWithContentsOfURL:u] isEqual:expected];
            emit(@{@"event":@"CHECK_INSIDE_ACCESSOR", @"match":@(match), @"text":text(u)});
            if (!match) { emit(@{@"event":@"REVISION_CONFLICT"}); return; }
            // Explicit checkpoint AFTER check and BEFORE rename, bounded by parent.
            if (getchar() == EOF) { emit(@{@"event":@"CANCELLED_BEFORE_WRITE"}); return; }
            NSString *stage = [root stringByAppendingPathComponent:[NSString stringWithFormat:@"stage-%d", getpid()]];
            NSError *writeError = nil;
            if (![proposed writeToFile:stage options:NSDataWritingWithoutOverwriting error:&writeError]) {
                emit(@{@"event":@"STAGE_ERROR", @"error":writeError.description}); return;
            }
            errno = 0;
            int rc = rename(stage.fileSystemRepresentation, u.fileSystemRepresentation), e = errno;
            emit(@{@"event":@"RENAME", @"rc":@(rc), @"errno":@(e), @"text":text(u)});
        }];
        emit(@{@"event":@"DONE", @"error":err.description ?: @"none"});
        return err ? 5 : 0;
    }
    if ([mode isEqual:@"presenter"] && argc == 4) {
        ProbePresenter *p = [ProbePresenter new];
        p.presentedItemURL = url;
        p.presentedItemOperationQueue = [NSOperationQueue new];
        p.presentedItemOperationQueue.maxConcurrentOperationCount = 1;
        p.dirty = [NSData dataWithContentsOfFile:@(argv[3])];
        [NSFileCoordinator addFilePresenter:p];
        emit(@{@"event":@"PRESENTER_READY", @"dirty":@(p.dirty != nil)});
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:20];
        NSString *stop = [root stringByAppendingPathComponent:@"stop-presenter"];
        while ([deadline timeIntervalSinceNow] > 0 && ![[NSFileManager defaultManager] fileExistsAtPath:stop]) {
            [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:.05]];
        }
        [NSFileCoordinator removeFilePresenter:p];
        emit(@{@"event":@"PRESENTER_STOPPED"}); return 0;
    }
    if ([mode isEqual:@"replace"] && argc == 4) {
        NSURL *newURL = [NSURL fileURLWithPath:@(argv[3])], *result = nil;
        NSError *err = nil;
        BOOL ok = [[NSFileManager defaultManager] replaceItemAtURL:url withItemAtURL:newURL
            backupItemName:@"foundation-backup.txt" options:NSFileManagerItemReplacementWithoutDeletingBackupItem
            resultingItemURL:&result error:&err];
        emit(@{@"event":@"FOUNDATION_REPLACE", @"ok":@(ok), @"result":result.path ?: @"nil", @"error":err.description ?: @"none"});
        snapshot(url); return ok ? 0 : 6;
    }
    if ([mode isEqual:@"version-add"] || [mode isEqual:@"version-restore"]) {
        NSError *err = nil;
        __block NSError *operationError = nil;
        NSFileCoordinator *c = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
        [c coordinateWritingItemAtURL:url options:0 error:&err byAccessor:^(NSURL *u) {
            NSString *idPath = [root stringByAppendingPathComponent:@"version-id.archive"];
            if ([mode isEqual:@"version-add"]) {
                NSFileVersion *v = [NSFileVersion addVersionOfItemAtURL:u withContentsOfURL:u options:0 error:&operationError];
                if (v) {
                    NSData *data = [NSKeyedArchiver archivedDataWithRootObject:v.persistentIdentifier requiringSecureCoding:NO error:&operationError];
                    if (data) [data writeToFile:idPath options:NSDataWritingWithoutOverwriting error:&operationError];
                }
                emit(@{@"event":@"VERSION_ADDED", @"version":version(v), @"error":operationError.description ?: @"none"});
            } else {
                // Initialize the public version subsystem before decoding its opaque ID.
                // No private class lookup, mapping, or framework linkage.
                (void)[NSFileVersion otherVersionsOfItemAtURL:u];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
                id identifier = [NSKeyedUnarchiver unarchiveTopLevelObjectWithData:[NSData dataWithContentsOfFile:idPath] error:&operationError];
#pragma clang diagnostic pop
                NSFileVersion *v = identifier ? [NSFileVersion versionOfItemAtURL:u forPersistentIdentifier:identifier] : nil;
                NSURL *out = v ? [v replaceItemAtURL:u options:0 error:&operationError] : nil;
                emit(@{@"event":@"VERSION_RESTORE", @"found":@(v != nil), @"result":out.path ?: @"nil", @"error":operationError.description ?: @"none"});
            }
        }];
        snapshot(url); return (err || operationError) ? 7 : 0;
    }
    return 2;
}}
