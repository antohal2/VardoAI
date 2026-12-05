// Kernel-bound TCP peer check. Examines only the caller-pinned process, not
// environment, credentials, files, unrelated PIDs, or application payloads.
#include <arpa/inet.h>
#include <libproc.h>
#include <sys/proc_info.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int main(int argc,char **argv){
 if(argc!=3&&argc!=7)return 90;
 pid_t pid=(pid_t)strtol(argv[2],0,10);if(pid<=0)return 91;
 struct proc_bsdinfo identity={0};
 if(proc_pidinfo(pid,PROC_PIDTBSDINFO,0,&identity,sizeof(identity))!=sizeof(identity))return 92;
 if(argc==3&&strcmp(argv[1],"identity")==0){printf("%llu:%llu\n",(unsigned long long)identity.pbi_start_tvsec,(unsigned long long)identity.pbi_start_tvusec);return 0;}
 if(strcmp(argv[1],"match")||identity.pbi_start_tvsec!=strtoull(argv[3],0,10)||identity.pbi_start_tvusec!=strtoull(argv[4],0,10))return 93;
 int local=atoi(argv[5]),foreign=atoi(argv[6]);if(local<=0||local>65535||foreign<=0||foreign>65535)return 94;
 int bytes=proc_pidinfo(pid,PROC_PIDLISTFDS,0,0,0);if(bytes<=0||bytes>16*1024*1024)return 95;
 struct proc_fdinfo *fds=calloc(1,(size_t)bytes);if(!fds)return 96;
 int got=proc_pidinfo(pid,PROC_PIDLISTFDS,0,fds,bytes),found=0;
 for(int i=0;i<got/(int)sizeof(*fds);i++)if(fds[i].proc_fdtype==PROX_FDTYPE_SOCKET){
  struct socket_fdinfo info={0};if(proc_pidfdinfo(pid,fds[i].proc_fd,PROC_PIDFDSOCKETINFO,&info,sizeof(info))!=sizeof(info))continue;
  if(info.psi.soi_family!=AF_INET||info.psi.soi_kind!=SOCKINFO_TCP)continue;
  struct in_sockinfo *s=&info.psi.soi_proto.pri_tcp.tcpsi_ini;
  if(ntohs((unsigned short)s->insi_lport)==local&&ntohs((unsigned short)s->insi_fport)==foreign&&s->insi_laddr.ina_46.i46a_addr4.s_addr==htonl(INADDR_LOOPBACK)&&s->insi_faddr.ina_46.i46a_addr4.s_addr==htonl(INADDR_LOOPBACK)){found=1;break;}
 }
 free(fds);return found?0:1;
}
