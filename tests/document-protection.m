// Test-only, locally authored encrypted PDF from the synthetic PDF fixture.
#import <Foundation/Foundation.h>
#import <PDFKit/PDFKit.h>
int main(int argc,const char **argv){@autoreleasepool{if(argc!=3)return 2;PDFDocument *d=[[PDFDocument alloc]initWithURL:[NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]]];if(!d)return 3;NSDictionary *options=@{PDFDocumentUserPasswordOption:@"synthetic-fixture-only",PDFDocumentOwnerPasswordOption:@"synthetic-owner-only"};return [d writeToURL:[NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[2]]] withOptions:options]?0:4;}}
