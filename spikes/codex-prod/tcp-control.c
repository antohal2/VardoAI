// Benign TCP reachability control. No transmitted bytes, auth or Keychain calls.
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <unistd.h>
int main(int argc,char **argv){if(argc!=3)return 90;int port=atoi(argv[2]);if(port<1||port>65535)return 91;struct sockaddr_in a={0};a.sin_family=AF_INET;a.sin_port=htons(port);if(inet_pton(AF_INET,argv[1],&a.sin_addr)!=1)return 92;int fd=socket(AF_INET,SOCK_STREAM,0);if(fd<0)return 93;fcntl(fd,F_SETFL,fcntl(fd,F_GETFL)|O_NONBLOCK);int r=connect(fd,(struct sockaddr*)&a,sizeof(a)),e=errno;if(r<0&&e==EINPROGRESS){struct pollfd p={fd,POLLOUT,0};int n=poll(&p,1,3000);if(n>0){socklen_t z=sizeof(e);getsockopt(fd,SOL_SOCKET,SO_ERROR,&e,&z);r=e?-1:0;}else{r=-1;e=n==0?ETIMEDOUT:errno;}}if(r==0)e=0;close(fd);printf("{\"result\":%d,\"errno\":%d,\"payload_bytes_sent\":0,\"keychain_calls\":0}\n",r,e);return 0;}
