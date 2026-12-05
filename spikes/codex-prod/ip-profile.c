// Benign TCP handshake to a caller-pinned official endpoint. No HTTP, TLS,
// credential storage, item queries or payload transmission.
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <sys/socket.h>
#include <unistd.h>
int main(int argc,char **argv){
 if(argc!=2)return 90;
 struct sockaddr_in address={0};address.sin_family=AF_INET;address.sin_port=htons(443);
 if(inet_pton(AF_INET,argv[1],&address.sin_addr)!=1)return 91;
 int fd=socket(AF_INET,SOCK_STREAM,0);if(fd<0)return 92;
 fcntl(fd,F_SETFL,fcntl(fd,F_GETFL)|O_NONBLOCK);
 int result=connect(fd,(struct sockaddr*)&address,sizeof(address)),error=errno;
 if(result<0&&error==EINPROGRESS){struct pollfd p={fd,POLLOUT,0};int ready=poll(&p,1,5000);if(ready>0){socklen_t n=sizeof(error);getsockopt(fd,SOL_SOCKET,SO_ERROR,&error,&n);result=error? -1:0;}else{result=-1;error=ready==0?ETIMEDOUT:errno;}}
 if(result==0)error=0;close(fd);
 printf("{\"operation\":\"TCP_connect_443\",\"result\":%d,\"errno\":%d,\"http_bytes_sent\":0,\"keychain_calls\":0}\n",result,error);
 return 0;
}
