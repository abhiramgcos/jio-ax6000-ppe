// Build with the OpenWrt target compiler: gcc -Os -Wall -Wextra -o lan-count lan-count.c
#include <arpa/inet.h>
#include <linux/if_packet.h>
#include <linux/if_ether.h>
#include <net/if.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#define DIR "/var/run/netui-lan/"
#define N 512
struct entry {
    unsigned char mac[6];
    int port;
    unsigned long long rx, tx;
};
static struct entry rows[N];
static long long now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec*1000LL+t.tv_nsec/1000000;
}
static int wanted(void) {
    struct stat st;
    return !stat(DIR "request",&st) && labs(time(NULL)-st.st_mtime)<12;
}
static void count(int fd,int port) {
    for(int i=0;i<256;i++) {
        unsigned char h[ETH_HLEN];
        struct sockaddr_ll addr;
        socklen_t len=sizeof(addr);
        ssize_t size=recvfrom(fd,h,sizeof(h),MSG_TRUNC|MSG_DONTWAIT,(void*)&addr,&len);
        if(size<0) break;
        if(size<ETH_HLEN) continue;
        int out=addr.sll_pkttype==PACKET_OUTGOING;
        unsigned char *mac=h+(out?0:6);
        if(mac[0]&1) continue;
        unsigned hash=port;
        for(int j=0;j<6;j++) hash=hash*31+mac[j];
        for(int j=0;j<16;j++) {
            struct entry *r=&rows[(hash+j)%N];
            if(!r->port) { r->port=port; memcpy(r->mac,mac,6); }
            if(r->port!=port || memcmp(r->mac,mac,6)) continue;
            if(out) r->tx+=size; else r->rx+=size;
            break;
        }
    }
}
static void session(void) {
    struct pollfd fds[4];
    unsigned drops[4]={0};
    memset(rows,0,sizeof rows);
    long long epoch=now(),next=epoch;
    for(int i=0;i<4;i++) {
        char name[]="lan1";
        name[3]+=i;
        struct sockaddr_ll a={.sll_family=AF_PACKET,.sll_protocol=htons(ETH_P_ALL),.sll_ifindex=if_nametoindex(name)};
        int fd=socket(AF_PACKET,SOCK_RAW,0);
        if(fd>=0 && (!a.sll_ifindex || bind(fd,(void*)&a,sizeof a))) {close(fd);fd=-1;}
        fds[i]=(struct pollfd){.fd=fd,.events=POLLIN};
    }
    while(1) {
        poll(fds,4,100);
        for(int i=0;i<4;i++) if(fds[i].revents&POLLIN) count(fds[i].fd,i+1);
        long long at=now();
        if(at<next) continue;
        if(!wanted()) break;
        next=at+500;
        FILE *f=fopen(DIR "next","w");
        if(!f) break;
        fprintf(f,"{\"at\":%lld,\"epoch\":%lld,\"ports\":{",at,epoch);
        for(int i=0;i<4;i++) {
            struct tpacket_stats st={0};
            socklen_t size=sizeof st;
            int ok=!getsockopt(fds[i].fd,SOL_PACKET,PACKET_STATISTICS,&st,&size);
            drops[i]+=st.tp_drops;
            fprintf(f,"%s\"lan%d\":%d",i?",":"",i+1,ok?(int)drops[i]:-1);
        }
        fprintf(f,"},\"clients\":{");
        int n=0;
        for(int i=0;i<N;i++) if(rows[i].port) {
            unsigned char *m=rows[i].mac;
            fprintf(f,"%s\"lan%d/%02x:%02x:%02x:%02x:%02x:%02x\":[%llu,%llu]",
                n++?",":"",rows[i].port,m[0],m[1],m[2],m[3],m[4],m[5],rows[i].rx,rows[i].tx);
        }
        fputs("}}\n",f);
        if(fclose(f)==0) rename(DIR "next",DIR "sample");
    }
    for(int i=0;i<4;i++) if(fds[i].fd>=0) close(fds[i].fd);
    unlink(DIR "sample");
}
int main(void) {
    umask(077);
    mkdir(DIR,0700);
    for(;;) {
        if(wanted()) session();
        sleep(1);
    }
}
